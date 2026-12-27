// Fetch public GitHub account activity and the account avatar for the profile renderer.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const dir = new URL(".", import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(await readFile(new URL("config.json", dir), "utf8"));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  throw new Error("GITHUB_TOKEN is required to fetch live GitHub profile statistics.");
}

const languages = "languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }";
const query =
  "query($login: String!, $from: DateTime!, $to: DateTime!, $prQuery: String!) {" +
  " user(login: $login) {" +
  "  createdAt avatarUrl(size: 512)" +
  "  followers { totalCount } pullRequests { totalCount } issues { totalCount }" +
  "  repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100) {" +
  "   totalCount nodes { nameWithOwner stargazerCount " + languages + " }" +
  "  }" +
  "  contributionsCollection(from: $from, to: $to) {" +
  "   totalCommitContributions restrictedContributionsCount" +
  "   contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }" +
  "   commitContributionsByRepository(maxRepositories: 100) {" +
  "    repository { nameWithOwner isPrivate " + languages + " }" +
  "   }" +
  "  }" +
  " }" +
  " search(query: $prQuery, type: ISSUE, first: 8) {" +
  "  issueCount nodes { ... on PullRequest { title number url state createdAt updatedAt mergedAt repository { nameWithOwner } } }" +
  " }" +
  "}";

const now = new Date();
const from = new Date(now);
from.setFullYear(from.getFullYear() - 1);

const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: {
    Authorization: "bearer " + token,
    "Content-Type": "application/json",
    "User-Agent": "mllkmoha-profile-cards"
  },
  body: JSON.stringify({
    query,
    variables: {
      login: config.username,
      from: from.toISOString(),
      to: now.toISOString(),
      prQuery: `author:${config.username} is:pr sort:updated-desc`
    }
  })
});

const body = await response.json();
if (!response.ok || body.errors?.length) {
  throw new Error("GitHub GraphQL request failed: " + JSON.stringify(body.errors ?? body));
}
if (!body.data?.user) {
  throw new Error("GitHub user not found: " + config.username);
}

const user = body.data.user;
const contributions = user.contributionsCollection;
const recentPullRequests = (body.data.search?.nodes ?? [])
  .filter((item) => item?.repository?.nameWithOwner)
  .map((item) => ({
    title: item.title,
    number: item.number,
    url: item.url,
    state: item.state,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    mergedAt: item.mergedAt,
    repository: item.repository.nameWithOwner
  }));
const repos = new Map();

for (const repo of user.repositories.nodes) {
  repos.set(repo.nameWithOwner, repo);
}
for (const item of contributions.commitContributionsByRepository) {
  const repo = item.repository;
  if (repo && !repo.isPrivate) repos.set(repo.nameWithOwner, repo);
}

const languageBytes = {};
for (const repo of repos.values()) {
  for (const edge of repo.languages.edges) {
    const name = edge.node.name;
    languageBytes[name] = (languageBytes[name] ?? 0) + edge.size;
  }
}

const avatarUrl = new URL(user.avatarUrl);
avatarUrl.searchParams.set("size", "512");
const avatarResponse = await fetch(avatarUrl, {
  headers: { "User-Agent": "mllkmoha-profile-cards" }
});
if (!avatarResponse.ok) {
  throw new Error("Unable to download GitHub avatar: HTTP " + avatarResponse.status);
}
const avatarBuffer = Buffer.from(await avatarResponse.arrayBuffer());
const avatarPath = resolve(root, "profile", config.photo.file);
await mkdir(dirname(avatarPath), { recursive: true });
await sharp(avatarBuffer)
  .rotate()
  .resize(512, 512, { fit: "cover" })
  .png()
  .toFile(avatarPath);

const projectDetailsEntries = await Promise.all(config.projects.map(async (project) => {
  const [owner, name] = project.repo.split("/");
  const url = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(name);
  const response = await fetch(url, {
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "mllkmoha-profile-cards"
    }
  });
  if (!response.ok) {
    console.warn("Skipping repository metadata for " + project.repo + ": HTTP " + response.status);
    return [project.repo, null];
  }
  const repo = await response.json();
  return [project.repo, {
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    openIssues: repo.open_issues_count,
    updatedAt: repo.updated_at,
    pushedAt: repo.pushed_at,
    language: repo.language
  }];
}));
const projectDetails = Object.fromEntries(projectDetailsEntries.filter(([, value]) => value !== null));

const data = {
  fetchedAt: new Date().toISOString(),
  createdAt: user.createdAt,
  stats: {
    commits: contributions.totalCommitContributions,
    privateContributions: contributions.restrictedContributionsCount,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: user.repositories.nodes.reduce((sum, repo) => sum + repo.stargazerCount, 0),
    repositories: user.repositories.totalCount,
    followers: user.followers.totalCount,
    contributions: contributions.contributionCalendar.totalContributions
  },
  languages: languageBytes,
  languageRepositoryCount: repos.size,
  recentPullRequests,
  totalPullRequests: body.data.search?.issueCount ?? user.pullRequests.totalCount,
  projectDetails,
  calendar: {
    total: contributions.contributionCalendar.totalContributions,
    days: contributions.contributionCalendar.weeks.flatMap((week) =>
      week.contributionDays.map((day) => [day.date, day.contributionCount])
    )
  }
};

await mkdir(new URL("data/", dir), { recursive: true });
await writeFile(new URL("data/github.json", dir), JSON.stringify(data, null, 2) + "\n");

console.log(
  "Fetched " + data.calendar.days.length + " contribution days, " +
  repos.size + " public repositories, " + Object.keys(languageBytes).length +
  " languages, and the GitHub avatar."
);
