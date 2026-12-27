// Fetches public GitHub profile statistics for the SVG renderer.
// Uses only Node.js built-ins; GITHUB_TOKEN is provided by GitHub Actions.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(resolve(root, 'profile/config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;
const output = resolve(root, 'profile/data/github.json');

if (!token) {
  console.error('GITHUB_TOKEN is required to fetch live GitHub statistics.');
  process.exit(1);
}

const to = new Date();
const from = new Date(to);
from.setFullYear(from.getFullYear() - 1);

const query = `query ProfileData($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    createdAt
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100) {
      totalCount
      nodes {
        nameWithOwner
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name } }
        }
      }
    }
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
      commitContributionsByRepository(maxRepositories: 100) {
        repository {
          nameWithOwner
          isPrivate
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name } }
          }
        }
      }
    }
  }
}`;

async function githubGraphQL() {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'mllkmoha-profile-cards'
    },
    body: JSON.stringify({
      query,
      variables: { login: config.username, from: from.toISOString(), to: to.toISOString() }
    })
  });
  const body = await response.json();
  if (!response.ok || body.errors?.length) {
    throw new Error(`GitHub GraphQL request failed (${response.status}): ${JSON.stringify(body.errors ?? body)}`);
  }
  if (!body.data?.user) throw new Error(`GitHub user not found: ${config.username}`);
  return body.data.user;
}

function collectLanguages(user) {
  const repositories = new Map();
  for (const repo of user.repositories.nodes) repositories.set(repo.nameWithOwner, repo);
  for (const item of user.contributionsCollection.commitContributionsByRepository) {
    const repo = item.repository;
    if (repo && !repo.isPrivate) repositories.set(repo.nameWithOwner, repo);
  }
  const bytes = {};
  for (const repo of repositories.values()) {
    for (const edge of repo.languages.edges) {
      bytes[edge.node.name] = (bytes[edge.node.name] ?? 0) + edge.size;
    }
  }
  return { bytes, repositoryCount: repositories.size };
}

const user = await githubGraphQL();
const contributions = user.contributionsCollection;
const languageInfo = collectLanguages(user);
const stats = {
  commits: contributions.totalCommitContributions,
  privateContributions: contributions.restrictedContributionsCount,
  pullRequests: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: user.repositories.nodes.reduce((sum, repo) => sum + repo.stargazerCount, 0),
  repositories: user.repositories.totalCount,
  followers: user.followers.totalCount,
  contributions: contributions.contributionCalendar.totalContributions
};

const data = {
  fetchedAt: new Date().toISOString(),
  createdAt: user.createdAt,
  stats,
  languages: languageInfo.bytes,
  languageRepositoryCount: languageInfo.repositoryCount,
  calendar: {
    total: contributions.contributionCalendar.totalContributions,
    days: contributions.contributionCalendar.weeks.flatMap(week =>
      week.contributionDays.map(day => [day.date, day.contributionCount])
    )
  }
};

await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Fetched ${data.calendar.days.length} contribution days, ${languageInfo.repositoryCount} public repositories and ${Object.keys(data.languages).length} languages.`);
console.log(`Stats: ${JSON.stringify(stats)}`);
