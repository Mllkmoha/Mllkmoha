// Generate animated light/dark profile cards and the profile README.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import * as si from "simple-icons";
import subsetFont from "subset-font";

const DIR = new URL(".", import.meta.url);
const ROOT = new URL("../", DIR);
const config = JSON.parse(await readFile(new URL("config.json", DIR), "utf8"));
const data = JSON.parse(await readFile(new URL("data/github.json", DIR), "utf8"));
const CARDS = new URL("cards/", DIR);
await mkdir(CARDS, { recursive: true });

const fontDir = createRequire(import.meta.url)
  .resolve("@fontsource/jetbrains-mono/package.json")
  .replace(/package\.json$/, "files/");
const FONTS = {
  400: await readFile(fontDir + "jetbrains-mono-latin-400-normal.woff2"),
  700: await readFile(fontDir + "jetbrains-mono-latin-700-normal.woff2")
};

const THEMES = {
  light: {
    card: "#F4F8FF", surfaceTop: "#FFFFFF", surfaceBottom: "#EDF4FF",
    border: "#D9E5F7", text: "#15243D", muted: "#647895", tile: "#EAF1FD",
    glow: "#6FA7FF",
    sq: ["#EAF1FD", "#C9DBFA", "#93B7F5", "#4D86E8", "#2457B7"], accent: "#3978E5",
    hi: "#245FCB", sweep: "#FFFFFF",
    face: ["#102A57", "#173B78", "#2457A8", "#3475D0", "#4D86E8", "#82ADEF", "#BCD2F8"],
    langs: ["#2457B7", "#3978E5", "#6C9CEB", "#93B7F5", "#647895", "#C2D4F0"]
  },
  dark: {
    card: "#091426", surfaceTop: "#10213A", surfaceBottom: "#071122",
    border: "#203653", text: "#EAF2FF", muted: "#91A7C5", tile: "#11243E",
    glow: "#3978E5",
    sq: ["#11243E", "#173A69", "#2457A8", "#3978E5", "#82B6FF"], accent: "#4D8DFF",
    hi: "#8FC0FF", sweep: "#E8F2FF",
    face: ["#0C1F42", "#123366", "#19458D", "#2457B7", "#3978E5", "#6FA7F6", "#A8CBFF"],
    langs: ["#82B6FF", "#4D8DFF", "#3978E5", "#2457A8", "#91A7C5", "#334D70"]
  }
};

const esc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const fmt = (value) => Number(value ?? 0).toLocaleString("en-US");
const hash7 = (value) => createHash("sha1").update(value).digest("hex").slice(0, 7);

function rng(seed) {
  if (typeof seed === "string") {
    seed = [...seed].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) | 0, 7);
  }
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function luminance(hex) {
  const channels = hex.match(/\w\w/g).map((part) => parseInt(part, 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function wrap(value, max) {
  const lines = [""];
  for (const word of String(value).split(/\s+/)) {
    const index = lines.length - 1;
    if ((lines[index] + " " + word).trim().length > max) lines.push(word);
    else lines[index] = (lines[index] + " " + word).trim();
  }
  return lines;
}

const STATES = {
  pop: ["opacity:0;transform:scale(.2)", "opacity:1;transform:scale(1)"],
  fade: ["opacity:0", "opacity:1"],
  rise: ["opacity:0;transform:translateY(8px)", "opacity:1;transform:translateY(0)"],
  slide: ["opacity:0;transform:translateX(-10px)", "opacity:1;transform:translateX(0)"],
  drop: ["opacity:0;transform:translateY(-70px)", "opacity:1;transform:translateY(0)"],
  flip: ["opacity:0;transform:scaleX(0)", "opacity:1;transform:scaleX(1)"]
};

class Anim {
  constructor(total) {
    this.total = total;
    this.rules = new Map();
  }
  pct(time) {
    return Math.min(100, Math.max(0, (time / this.total) * 100)).toFixed(2);
  }
  cls(type, start, end) {
    const quantize = (value) => Math.round(value * 20);
    const name = type + quantize(start) + "_" + quantize(end);
    if (!this.rules.has(name)) {
      const states = STATES[type];
      const a = this.pct(quantize(start) / 20);
      const b = this.pct(quantize(start) / 20 + 0.4);
      const c = this.pct(quantize(end) / 20);
      const d = this.pct(quantize(end) / 20 + 0.35);
      this.rules.set(
        name,
        "@keyframes " + name + "{0%," + a + "%{" + states[0] + "}" +
        b + "%," + c + "%{" + states[1] + "}" + d + "%,100%{" + states[0] + "}}" +
        "." + name + "{animation:" + name + " " + this.total + "s cubic-bezier(.2,.7,.3,1) infinite}"
      );
    }
    return type === "fade" ? name : name + " p";
  }
  raw(name, css) {
    this.rules.set(name, css);
    return name;
  }
  css() {
    return [...this.rules.values()].join("");
  }
}

function textOf(svg) {
  let text = " 0123456789";
  for (const match of svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)) {
    text += match[1].replace(/<[^>]+>/g, "");
  }
  return text
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'");
}

async function svgCard({ width, height, theme, title, body, anim, defs = "" }) {
  const characters = textOf(body);
  const [regular, bold] = await Promise.all([400, 700].map((weight) =>
    subsetFont(FONTS[weight], characters, { targetFormat: "woff2" })
  ));
  const face = (font, weight) =>
    "@font-face{font-family:J; font-weight:" + weight +
    "; src:url(data:font/woff2;base64," + font.toString("base64") + ') format("woff2")}';

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + " " + height + '" role="img" aria-label="' + esc(title) + '">' +
    "<title>" + esc(title) + "</title><style>" + face(regular, 400) + face(bold, 700) +
    "text{font-family:J,ui-monospace,SFMono-Regular,Menlo,monospace;fill:" + theme.text + "}" +
    ".m{fill:" + theme.muted + "}.a{fill:" + theme.hi + "}.b{font-weight:700}" +
    ".p{transform-box:fill-box;transform-origin:center}" + anim.css() +
    "@media(prefers-reduced-motion:reduce){*{animation:none!important}}" +
    "</style>" +
    '<defs><linearGradient id="surfaceGradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + theme.surfaceTop + '"/><stop offset="1" stop-color="' + theme.surfaceBottom + '"/></linearGradient>' +
    '<radialGradient id="ambientGlow" cx="100%" cy="0%" r="88%"><stop offset="0" stop-color="' + theme.glow + '" stop-opacity=".19"/><stop offset=".58" stop-color="' + theme.glow + '" stop-opacity=".035"/><stop offset="1" stop-color="' + theme.glow + '" stop-opacity="0"/></radialGradient></defs>' +
    defs +
    '<rect x=".5" y=".5" width="' + (width - 1) + '" height="' + (height - 1) +
    '" rx="16" fill="url(#surfaceGradient)" stroke="' + theme.border + '"/>' +
    '<rect x="1" y="1" width="' + (width - 2) + '" height="' + (height - 2) + '" rx="15" fill="url(#ambientGlow)"/>' +
    body + "</svg>"
  );
}

const txt = (x, y, value, size = 14, kind = "text", weight = 400, extra = "") => {
  const cls = (kind === "muted" ? "m " : kind === "accent" ? "a " : "") +
    (weight >= 700 ? "b" : "");
  return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" class="' +
    cls.trim() + '" ' + extra + ">" + esc(value) + "</text>";
};
const rect = (x, y, width, height, radius, fill, stroke = "none") =>
  '<rect x="' + x + '" y="' + y + '" width="' + width + '" height="' + height +
  '" rx="' + radius + '" fill="' + fill + '" stroke="' + stroke + '"/>';

function heading(theme, x, y, label, command) {
  return rect(x, y - 11, 11, 11, 2, theme.accent) +
    txt(x + 20, y, label, 15, "text", 700) +
    txt(x + 30 + label.length * 9, y, command, 12, "muted");
}

const LINE_ICONS = {
  globe: '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M2.5 12h19M4 7h16M4 17h16"/>',
  linkedin: '<rect x="2.5" y="2.5" width="19" height="19" rx="3"/><path d="M7.5 10.5v6M7.5 7.3v.2M11.5 16.5v-6M11.5 13c0-1.7 1-2.7 2.4-2.7 1.4 0 2.1.9 2.1 2.6v3.6"/>',
  github: '<path d="M9 19c-4.2 1.3-4.2-2.1-5.9-2.5M15 21v-3.2c0-.9.1-1.5-.4-2.1 3.4-.4 6.9-1.7 6.9-7.5 0-1.7-.6-3.1-1.7-4.2.2-.5.7-2.1-.2-4.1 0 0-1.4-.4-4.6 1.7a16 16 0 0 0-8.3 0C3.5-.5 2.1-.1 2.1-.1c-.9 2-.4 3.6-.2 4.1A6.1 6.1 0 0 0 .2 8.2c0 5.8 3.5 7.1 6.9 7.5-.4.5-.5 1.1-.5 2.1V21"/>',
  code: '<rect x="2.5" y="2.5" width="19" height="19" rx="3"/><path d="M9 9l-3 3 3 3M15 9l3 3-3 3M13 7.5l-2 9"/>'
};

function icon(key, theme, background, size, x, y) {
  const brand = si[key];
  const scale = size / 24;
  if (brand?.path) {
    const color = contrast("#" + brand.hex, background) < 1.6 ? theme.text : "#" + brand.hex;
    return '<g transform="translate(' + x + " " + y + ') scale(' + scale + ')">' +
      '<path d="' + brand.path + '" fill="' + color + '"/></g>';
  }
  const content = LINE_ICONS[key] ?? LINE_ICONS.code;
  return '<g transform="translate(' + x + " " + y + ') scale(' + scale +
    ')" fill="none" stroke="' + theme.text +
    '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    content + "</g>";
}

const GLYPHS = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".####"],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."]
};

async function facePixels() {
  const crop = config.photo.crop;
  const avatarPath = fileURLToPath(new URL(config.photo.file, DIR));
  const result = await sharp(avatarPath)
    .extract({ left: crop.left, top: crop.top, width: crop.size, height: crop.size })
    .resize(40, 40, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const levels = [];
  for (let i = 0; i < 1600; i++) {
    const alpha = result.data[i * 4 + 3];
    const gray = 0.299 * result.data[i * 4] +
      0.587 * result.data[i * 4 + 1] + 0.114 * result.data[i * 4 + 2];
    levels.push(alpha < 128 ? -1 : gray);
  }
  const sorted = levels.filter((value) => value >= 0).sort((a, b) => a - b);
  return levels.map((value) =>
    value < 0 ? -1 : Math.min(6, Math.floor((sorted.indexOf(value) / sorted.length) * 7))
  );
}

async function animatedPortrait(pixels) {
  const width = 360;
  const height = 164;
  const frameCount = 36;
  const frames = [];
  const colors = THEMES.dark;
  const faceStartX = 34;
  const faceStartY = 30;
  const pixelSize = 2.7;

  for (let frame = 0; frame < frameCount; frame++) {
    const phase = (Math.PI * 2 * frame) / frameCount;
    const pulse = 0.5 + 0.5 * Math.sin(phase);
    const scanY = faceStartY + 2 + (0.5 + 0.5 * Math.sin(phase - Math.PI / 2)) * 96;
    let portrait = "";

    pixels.forEach((level, index) => {
      if (level < 0) return;
      const x = faceStartX + (index % 40) * pixelSize;
      const y = faceStartY + Math.floor(index / 40) * pixelSize;
      portrait += '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) +
        '" width="2.25" height="2.25" rx=".35" fill="' + colors.face[level] + '"/>';
    });

    const barWidth = 112 + Math.round(pulse * 34);
    const statusOpacity = (0.32 + pulse * 0.68).toFixed(2);
    const scan = '<rect x="33" y="' + scanY.toFixed(1) +
      '" width="112" height="2" rx="1" fill="#8FC0FF" opacity=".7"/>' +
      '<rect x="33" y="' + (scanY - 5).toFixed(1) +
      '" width="112" height="12" fill="#4D8DFF" opacity=".08"/>';

    const dots = Array.from({ length: 12 }, (_, index) => {
      const x = 180 + index * 12;
      const level = (index + frame) % 4;
      return '<rect x="' + x + '" y="91" width="7" height="' +
        (5 + level * 3) + '" rx="2" fill="' + colors.sq[Math.min(4, level + 1)] +
        '" opacity="' + (0.42 + pulse * 0.58).toFixed(2) + '"/>';
    }).join("");

    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
      '" viewBox="0 0 ' + width + ' ' + height + '">' +
      '<rect width="360" height="164" rx="13" fill="#091426"/>' +
      '<rect x=".75" y=".75" width="358.5" height="162.5" rx="12" fill="none" stroke="#203653"/>' +
      '<path d="M12 23H348M12 142H348" stroke="#1B3150" stroke-width="1"/>' +
      '<circle cx="18" cy="12" r="3" fill="#4D8DFF"/>' +
      '<circle cx="29" cy="12" r="3" fill="#82B6FF" opacity=".65"/>' +
      '<circle cx="40" cy="12" r="3" fill="#2457A8" opacity=".8"/>' +
      '<text x="54" y="16" font-family="DejaVu Sans Mono,monospace" font-size="8" fill="#91A7C5">PROFILE / BUILD LOG</text>' +
      '<rect x="27" y="22" width="124" height="124" rx="9" fill="#11243E" stroke="#294A78"/>' +
      '<rect x="33" y="28" width="112" height="108" rx="4" fill="#0C1F42"/>' +
      portrait + scan +
      '<rect x="169" y="31" width="166" height="105" rx="8" fill="#0E1E35" stroke="#203653"/>' +
      '<text x="183" y="51" font-family="DejaVu Sans Mono,monospace" font-size="13" font-weight="700" fill="#EAF2FF">MOHAMED RAFIK</text>' +
      '<text x="183" y="69" font-family="DejaVu Sans Mono,monospace" font-size="8" letter-spacing=".6" fill="#91A7C5">FULL-STACK DEVELOPER</text>' +
      '<circle cx="188" cy="83" r="3" fill="#4D8DFF" opacity="' + statusOpacity + '"/>' +
      '<text x="197" y="86" font-family="DejaVu Sans Mono,monospace" font-size="8" fill="#A8C5EE">BUILDING &amp; SHIPPING</text>' +
      dots +
      '<rect x="183" y="108" width="138" height="4" rx="2" fill="#203653"/>' +
      '<rect x="183" y="108" width="' + barWidth + '" height="4" rx="2" fill="#4D8DFF"/>' +
      '<text x="183" y="127" font-family="DejaVu Sans Mono,monospace" font-size="8" fill="#91A7C5">TYPESCRIPT / REACT / NEXT.JS</text>' +
      '<text x="28" y="157" font-family="DejaVu Sans Mono,monospace" font-size="7" fill="#91A7C5">ALGERIA</text>' +
      '<text x="332" y="157" text-anchor="end" font-family="DejaVu Sans Mono,monospace" font-size="7" fill="#4D8DFF">BUILD / SHIP / REPEAT</text>' +
      '</svg>';

    frames.push(await sharp(Buffer.from(svg)).png().toBuffer());
  }

  const gifPath = new URL("portrait.gif", DIR);
  const output = await sharp(frames, { join: { animated: true } })
    .gif({ loop: 0, delay: 70, effort: 7, colours: 128, dither: 0.25, keepDuplicateFrames: true })
    .toFile(fileURLToPath(gifPath));

  if (output.pages !== frameCount || output.width !== width || output.pageHeight !== height) {
    throw new Error("Animated portrait GIF validation failed: " + JSON.stringify(output));
  }
  console.log("Generated animated portrait GIF: " + output.pages + " frames, " + output.size + " bytes.");
}

async function header(theme, pixels) {
  const anim = new Anim(12);
  const random = rng(config.username);
  let body = "";

  pixels.forEach((level, index) => {
    const column = index % 40;
    const row = Math.floor(index / 40);
    const x = 40 + column * 9;
    const y = 30 + row * 9;
    if (level < 0) {
      body += rect(x, y, 8, 8, 1.5, theme.sq[0]);
    } else {
      const time = 0.2 + row * 0.035 + Math.round(random() * 4) * 0.05;
      body += '<rect x="' + x + '" y="' + y + '" width="8" height="8" rx="1.5" fill="' +
        theme.face[level] + '" class="' + anim.cls("pop", time, 10.3 + row * 0.02) + '"/>';
    }
  });

  const name = config.name.toUpperCase().slice(0, 8);
  const columns = name.length * 6 + 1;
  const pixel = 16;
  const side = 13;
  const nx = 440 + Math.floor((800 - columns * pixel) / 2);
  const ny = 52;
  const lit = new Set();
  [...name].forEach((character, index) => {
    const glyph = GLYPHS[character] ?? GLYPHS[" "];
    glyph.forEach((line, row) => {
      [...line].forEach((value, col) => {
        if (value === "#") lit.add((1 + index * 6 + col) + "," + (1 + row));
      });
    });
  });

  let clip = "";
  for (let column = 0; column < columns; column++) {
    const reveal = 2.4 + column * 0.045;
    const flicker = "name" + column;
    anim.raw(
      flicker,
      "@keyframes " + flicker + "{0%," + anim.pct(reveal - 0.2) +
      "%{opacity:1}" + anim.pct(reveal + 0.2) + "%," +
      anim.pct(10.6 + column * 0.015) + "%{opacity:0}" +
      anim.pct(11.1 + column * 0.015) + "%,100%{opacity:1}}." +
      flicker + "{animation:" + flicker + " " + anim.total + "s infinite}"
    );
    for (let row = 0; row < 9; row++) {
      const x = nx + column * pixel;
      const y = ny + row * pixel;
      const attrs = 'x="' + x + '" y="' + y + '" width="' + side +
        '" height="' + side + '" rx="2.5"';
      body += "<rect " + attrs + ' fill="' + theme.sq[0] + '"/>';
      if (random() < 0.55) {
        const fill = theme.sq[1 + Math.floor(random() * 3)];
        body += '<rect ' + attrs + ' fill="' + fill + '" opacity="0" class="' + flicker + '"/>';
      }
      if (lit.has(column + "," + row)) {
        body += '<rect ' + attrs + ' fill="' + theme.accent +
          '" class="' + anim.cls("pop", reveal, 10.4 + column * 0.015) + '"/>';
        clip += "<rect " + attrs + "/>";
      }
    }
  }

  const sweepWidth = columns * pixel;
  anim.raw(
    "sweep",
    "@keyframes sweep{0%,40%{opacity:0;transform:translateX(0)}41%{opacity:.7}60%{opacity:.7;transform:translateX(" +
    (sweepWidth + 200) + "px)}61%,100%{opacity:0;transform:translateX(" +
    (sweepWidth + 200) + "px)}}.sweep{animation:sweep 12s ease-in-out infinite}"
  );
  const defs =
    "<defs><clipPath id=\"nameClip\">" + clip + "</clipPath>" +
    '<linearGradient id="sweepGradient" x1="0" x2="1">' +
    '<stop offset="0" stop-color="' + theme.sweep + '" stop-opacity="0"/>' +
    '<stop offset=".5" stop-color="' + theme.sweep + '" stop-opacity=".8"/>' +
    '<stop offset="1" stop-color="' + theme.sweep + '" stop-opacity="0"/>' +
    "</linearGradient></defs>";
  body += '<g clip-path="url(#nameClip)"><rect x="' + (nx - 200) + '" y="' + ny +
    '" width="200" height="' + (9 * pixel) +
    '" fill="url(#sweepGradient)" opacity="0" class="sweep"/></g>';

  const textX = nx + pixel;
  const textY = ny + 9 * pixel;
  body += '<text x="' + textX + '" y="' + (textY + 64) + '" font-size="20" class="b ' +
    anim.cls("rise", 3.6, 10.6) + '">' + esc(config.role) + "</text>";
  body += '<g class="' + anim.cls("rise", 3.9, 10.6) + '">' +
    '<rect x="' + textX + '" y="' + (textY + 86) +
    '" width="10" height="10" rx="2" fill="' + theme.accent + '"/>' +
    '<text x="' + (textX + 18) + '" y="' + (textY + 97) +
    '" font-size="14" class="m">' + esc(config.location) + "</text></g>";
  body += '<text x="' + textX + '" y="' + (textY + 130) +
    '" font-size="14" class="m ' + anim.cls("rise", 4.1, 10.6) + '">' +
    esc(config.fullName) + "  ·  github.com/" + esc(config.username) + "</text>";

  return { body, defs, anim };
}

async function about(theme) {
  const anim = new Anim(12);
  const items = config.about;
  const rowHeight = 36;
  const firstY = 82;
  const height = firstY + (items.length - 1) * rowHeight + 40;
  let body = heading(theme, 32, 44, "about", "git log --graph --oneline");
  anim.raw(
    "drawLine",
    "@keyframes drawLine{0%,3%{stroke-dashoffset:1}28%,90%{stroke-dashoffset:0}96%,100%{stroke-dashoffset:1}}.drawLine{animation:drawLine 12s ease-in-out infinite}"
  );
  body += '<path d="M48 ' + firstY + " V" + (firstY + (items.length - 1) * rowHeight) +
    '" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0" stroke="' +
    theme.accent + '" stroke-width="2.5" class="drawLine"/>';
  items.forEach((item, index) => {
    const y = firstY + index * rowHeight;
    const start = 0.3 + index * 0.42;
    const end = 10.5 + index * 0.05;
    body += '<rect x="42" y="' + (y - 6) + '" width="12" height="12" rx="3" ' +
      (index === 0
        ? 'fill="' + theme.card + '" stroke="' + theme.accent + '" stroke-width="2.5"'
        : 'fill="' + theme.accent + '"') +
      ' class="' + anim.cls("pop", start, end) + '"/>';
    const tag = String(item.tag ?? "LOG").toUpperCase();
    body += '<g class="' + anim.cls("slide", start + 0.1, end) + '">' +
      '<text x="72" y="' + (y + 5) + '" font-size="11" class="a b">' + esc(tag) + "</text>" +
      '<text x="176" y="' + (y + 5) + '" font-size="13">' + esc(item.message) + "</text>" +
      '<text x="1248" y="' + (y + 5) +
      '" font-size="11" text-anchor="end" class="m">' + esc(item.date) + "</text></g>";
  });
  return { width: 1280, height, body, anim };
}

async function stack(theme) {
  const anim = new Anim(12);
  const items = config.stack;
  const tile = 128;
  const gap = 22;
  const x0 = (1280 - (8 * tile + 7 * gap)) / 2;
  const y0 = 72;
  const rows = Math.ceil(items.length / 8);
  const height = y0 + rows * tile + (rows - 1) * gap + 34;
  let body = heading(theme, 32, 44, "stack", "ls ~/stack | wc -l  " + items.length);

  items.forEach((item, index) => {
    const x = x0 + (index % 8) * (tile + gap);
    const y = y0 + Math.floor(index / 8) * (tile + gap);
    body += '<g class="' + anim.cls("flip", 0.2 + index * 0.14, 10.4 + index * 0.03) + '">' +
      rect(x, y, tile, tile, 10, theme.tile, theme.border) +
      icon(item.icon, theme, theme.tile, 44, x + 42, y + 26) +
      '<text x="' + (x + tile / 2) + '" y="' + (y + 104) +
      '" font-size="13" text-anchor="middle" class="b">' + esc(item.name) + "</text></g>";
  });
  return { width: 1280, height, body, anim };
}

async function stats(theme) {
  const anim = new Anim(12);
  const values = data.stats;
  const items = [
    ["commits", values.commits],
    ["PRs", values.pullRequests],
    ["stars", values.stars],
    ["repos", values.repositories],
    ["followers", values.followers],
    ["contribs", values.contributions]
  ];
  let body = heading(theme, 32, 44, "stats", "github --public activity");
  const colWidth = (630 - 48) / 6;
  const baseline = 312;
  const barWidth = 42;
  const barHeight = 13;

  items.forEach(([label, value], column) => {
    const blocks = Math.max(1, Math.min(11, Math.round(Math.log10(Number(value) + 1) * 3.2)));
    const center = 32 + colWidth * column + colWidth / 2;
    for (let index = 0; index < blocks; index++) {
      const color = theme.sq[index < blocks / 3 ? 2 : index < (2 * blocks) / 3 ? 3 : 4];
      body += '<rect x="' + (center - barWidth / 2) +
        '" y="' + (baseline - (index + 1) * (barHeight + 4)) +
        '" width="' + barWidth + '" height="' + barHeight +
        '" rx="3" fill="' + color + '" class="' +
        anim.cls("drop", 0.3 + column * 0.25 + index * 0.08, 10.3 + column * 0.08) + '"/>';
    }
    const top = baseline - blocks * (barHeight + 4);
    body += '<text x="' + center + '" y="' + (top - 12) +
      '" font-size="20" text-anchor="middle" class="b ' +
      anim.cls("rise", 0.5 + column * 0.25 + blocks * 0.08, 10.3 + column * 0.08) +
      '">' + fmt(value) + "</text>";
    body += '<text x="' + center + '" y="' + (baseline + 26) +
      '" font-size="13" text-anchor="middle" class="m">' + label + "</text>";
  });

  const note = "commits: last 12 months, public" +
    (values.privateContributions ? "  ·  +" + fmt(values.privateContributions) + " private contributions" : "");
  body += txt(32, 378, note, 11, "muted");
  return { width: 630, height: 400, body, anim };
}

function languageShares() {
  const total = Object.values(data.languages).reduce((sum, value) => sum + value, 0) || 1;
  const all = Object.entries(data.languages)
    .map(([name, bytes]) => [name, (bytes / total) * 100])
    .sort((a, b) => b[1] - a[1]);
  const top = all.slice(0, 5).filter(([, share]) => share >= 1);
  const rest = 100 - top.reduce((sum, [, share]) => sum + share, 0);
  const list = rest > 0.5 ? [...top, ["Other", rest]] : top;
  const cells = list.map(([name, share]) => ({
    name,
    count: Math.floor(share),
    fraction: share % 1
  }));
  const remainder = 100 - cells.reduce((sum, item) => sum + item.count, 0);
  [...cells].sort((a, b) => b.fraction - a.fraction)
    .slice(0, remainder)
    .forEach((item) => item.count++);
  return cells;
}

async function languages(theme) {
  const anim = new Anim(12);
  const cells = languageShares();
  let body = heading(theme, 32, 44, "languages", "linguist --breakdown");
  const colors = cells.map((cell, index) => cell.name === "Other" ? theme.langs[5] : theme.langs[index]);
  const squares = cells.flatMap((cell, index) => Array(cell.count).fill(colors[index]));

  squares.forEach((color, index) => {
    const x = 36 + (index % 10) * 26;
    const y = 76 + Math.floor(index / 10) * 26;
    body += rect(x, y, 22, 22, 4, theme.sq[0]);
    body += '<rect x="' + x + '" y="' + y +
      '" width="22" height="22" rx="4" fill="' + color +
      '" class="' + anim.cls("pop", 0.4 + index * 0.03, 10.4 + Math.floor(index / 10) * 0.05) + '"/>';
  });

  cells.forEach((cell, index) => {
    const y = 96 + index * 36;
    body += '<g class="' + anim.cls("slide", 0.8 + index * 0.3, 10.6) + '">' +
      '<rect x="330" y="' + (y - 12) + '" width="14" height="14" rx="3" fill="' + colors[index] + '"/>' +
      '<text x="354" y="' + y + '" font-size="14">' + esc(cell.name) + "</text>" +
      '<text x="594" y="' + y + '" font-size="14" text-anchor="end" class="m">' +
      cell.count + "%</text></g>";
  });
  body += txt(32, 378, "each square represents 1% of source code across public repositories", 11, "muted");
  return { width: 630, height: 400, body, anim };
}

function streaks(days) {
  let longest = { count: 0 };
  let run = { count: 0 };
  for (const [date, count] of days) {
    if (count > 0) {
      run = run.count ? { ...run, count: run.count + 1, end: date } :
        { count: 1, start: date, end: date };
      if (run.count > longest.count) longest = run;
    } else {
      run = { count: 0 };
    }
  }
  let index = days.length - 1;
  if (days[index]?.[1] === 0) index--;
  let current = { count: 0 };
  for (; index >= 0 && days[index][1] > 0; index--) {
    current = {
      count: current.count + 1,
      start: days[index][0],
      end: current.end ?? days[index][0]
    };
  }
  return { longest, current };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const calendarDay = (date) => {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month: month - 1, day, label: MONTHS[month - 1] + " " + day };
};
const dateRange = (range) =>
  range.count
    ? calendarDay(range.start).label + " - " + calendarDay(range.end).label + ", " + calendarDay(range.end).year
    : "no streak yet";

async function streak(theme) {
  const anim = new Anim(14);
  const days = data.calendar.days;
  const counts = days.map(([, count]) => count).filter((count) => count > 0).sort((a, b) => a - b);
  const quantiles = [0.25, 0.5, 0.75].map((part) => counts[Math.floor(part * (counts.length - 1))] ?? 0);
  const level = (count) =>
    count === 0 ? 0 : count <= quantiles[0] ? 1 : count <= quantiles[1] ? 2 : count <= quantiles[2] ? 3 : 4;
  const ranges = streaks(days);
  let body = heading(theme, 32, 44, "streak", 'git log --since="1 year ago"');
  const x0 = 40;
  const y0 = 88;
  const cell = 14;
  const pitch = 17;
  const offset = new Date(days[0][0] + "T00:00:00Z").getUTCDay();
  const longestDays = new Set();
  if (ranges.longest.count) {
    let active = false;
    for (const [date] of days) {
      if (date === ranges.longest.start) active = true;
      if (active) longestDays.add(date);
      if (date === ranges.longest.end) break;
    }
  }

  let previousMonth = -1;
  let revealIndex = 0;
  const step = Math.min(0.15, 3.5 / Math.max(1, ranges.longest.count));
  days.forEach(([date, count], index) => {
    const column = Math.floor((index + offset) / 7);
    const row = (index + offset) % 7;
    const x = x0 + column * pitch;
    const y = y0 + row * pitch;
    const month = calendarDay(date).month;
    if (row === 0 && month !== previousMonth && column < 52) {
      body += txt(x, y0 - 9, MONTHS[month], 11, "muted");
      previousMonth = month;
    }
    body += rect(x, y, cell, cell, 3, theme.sq[0]);
    const value = level(count);
    if (value) {
      body += '<rect x="' + x + '" y="' + y + '" width="' + cell +
        '" height="' + cell + '" rx="3" fill="' + theme.sq[value] +
        '" class="' + anim.cls("pop", 0.2 + column * 0.025, 12.3 + column * 0.01) + '"/>';
    }
    if (longestDays.has(date)) {
      body += '<rect x="' + (x - 1) + '" y="' + (y - 1) +
        '" width="16" height="16" rx="4" fill="' + theme.hi +
        '" stroke="' + theme.text + '" stroke-opacity=".5" class="' +
        anim.cls("pop", 2.0 + revealIndex++ * step, 12.2) + '"/>';
    }
  });

  const legendY = y0 + 7 * pitch + 24;
  body += txt(x0, legendY, "Less", 11, "muted");
  theme.sq.forEach((color, index) => {
    body += rect(x0 + 38 + index * 17, legendY - 11, 14, 14, 3, color);
  });
  body += txt(x0 + 38 + 5 * 17 + 6, legendY, "More", 11, "muted");

  const right = 990;
  body += '<g class="' + anim.cls("rise", 1.0, 12.4) + '">' +
    txt(right, 104, fmt(data.calendar.total), 32, "text", 700) +
    txt(right, 126, "contributions in the last year", 12, "muted") + "</g>";
  body += '<g class="' + anim.cls("rise", 1.4, 12.4) + '">' +
    txt(right, 174, ranges.current.count + " days", 22, "text", 700) +
    txt(right, 194, "current streak · " + dateRange(ranges.current), 12, "muted") + "</g>";
  body += '<g class="' + anim.cls("rise", 2.0, 12.4) + '">' +
    txt(right, 242, ranges.longest.count + " days", 22, "accent", 700) +
    txt(right, 262, "longest streak · " + dateRange(ranges.longest), 12, "muted") + "</g>";

  return {
    width: 1280,
    height: 300,
    body,
    anim,
    label: fmt(data.calendar.total) + " contributions in the last year. Current streak " +
      ranges.current.count + " days, longest " + ranges.longest.count + " days."
  };
}

async function openSource(theme) {
  const anim = new Anim(12);
  const items = (data.recentPullRequests ?? []).slice(0, 6);
  const openCount = items.filter((item) => item.state === "OPEN").length;
  const mergedCount = items.filter((item) => Boolean(item.mergedAt)).length;
  const closedCount = items.filter((item) => item.state === "CLOSED" && !item.mergedAt).length;
  let body = heading(theme, 32, 44, "open source", "gh pr list --author " + config.username);
  body += txt(1248, 44, fmt(data.totalPullRequests ?? data.stats.pullRequests) + " total pull requests", 12, "muted", 400, 'text-anchor="end"');
  body += rect(28, 58, 1224, 38, 8, theme.tile, theme.border);
  body += txt(48, 82, "RECENT ACTIVITY", 10, "muted", 700, 'letter-spacing=".9"');
  body += txt(268, 82, openCount + " open", 11, "accent", 700);
  body += txt(392, 82, mergedCount + " merged", 11, "text", 700);
  body += txt(548, 82, closedCount + " closed", 11, "muted", 700);

  if (items.length === 0) {
    body += txt(48, 142, "No public pull requests were returned by GitHub search.", 14, "muted");
  } else {
    items.forEach((item, index) => {
      const y = 130 + index * 38;
      const status = item.mergedAt ? "MERGED" : item.state === "OPEN" ? "OPEN" : "CLOSED";
      const date = item.updatedAt
        ? new Date(item.updatedAt).toLocaleDateString("en", { month: "short", year: "numeric" }).toUpperCase()
        : "";
      const fullTitle = "#" + item.number + "  " + item.title;
      const firstLine = wrap(fullTitle, 96)[0];
      const title = firstLine.length < fullTitle.length ? firstLine.slice(0, 95) + "…" : firstLine;
      const repo = item.repository.length > 34 ? item.repository.slice(0, 31) + "..." : item.repository;
      body += '<g class="' + anim.cls("slide", 0.35 + index * 0.32, 10.8) + '">';
      body += '<circle cx="44" cy="' + (y - 4) + '" r="3.5" fill="' + (status === "MERGED" ? theme.hi : theme.accent) + '"/>';
      body += txt(60, y, title, 12, "text", 400);
      body += txt(890, y, repo, 11, "muted", 400);
      body += txt(1155, y, status, 10, status === "MERGED" ? "accent" : "text", 700);
      body += txt(1244, y, date, 10, "muted", 400, 'text-anchor="end"');
      body += "</g>";
    });
  }
  return { width: 1280, height: 130 + Math.max(1, items.length) * 38, body, anim, label: "Recent open-source pull requests by " + config.username };
}

async function projectsHeading(theme) {
  const anim = new Anim(12);
  const owners = new Set(config.projects.map((project) => project.repo.split("/")[0]));
  let body = heading(theme, 32, 54, "projects", "gh repo list --sort=interesting");
  body += txt(
    1248, 54,
    config.projects.length + " projects across " + owners.size + " owners",
    12, "muted", 400, 'text-anchor="end"'
  );
  return { width: 1280, height: 84, body, anim };
}

async function project(theme, project, index) {
  const anim = new Anim(12);
  const random = rng(project.repo);
  const live = data.projectDetails?.[project.repo] ?? {};
  let body = "";
  for (let i = 0; i < 7; i++) {
    const x = 630 - 32 - (7 - i) * 15;
    const color = theme.sq[1 + Math.floor(random() * 4)];
    body += '<rect x="' + x + '" y="28" width="11" height="11" rx="2.5" fill="' +
      color + '" class="' + anim.cls("pop", 0.2 + i * 0.08, 10.5) + '"/>';
  }
  body += '<g class="' + anim.cls("rise", 0.4, 10.6) + '">' +
    txt(32, 54, project.name, 22, "text", 700) +
    txt(32, 78, project.repo, 12, "muted") + "</g>";
  if (live.pushedAt) {
    const pushed = new Date(live.pushedAt).toLocaleDateString("en", { month: "short", year: "numeric" }).toUpperCase();
    body += txt(598, 78, "LAST PUSH  " + pushed, 9, "muted", 400, 'text-anchor="end"');
  }
  wrap(project.description, 72).slice(0, 3).forEach((line, lineIndex) => {
    body += txt(32, 112 + lineIndex * 19, line, 12, "text", 400);
  });

  const metricsY = 194;
  const metricParts = [
    ["★", live.stars == null ? "stars unavailable" : fmt(live.stars) + " stars"],
    ["⑂", live.forks == null ? "forks unavailable" : fmt(live.forks) + (live.forks === 1 ? " fork" : " forks")],
    ["●", live.language ?? project.language]
  ];
  let x = 32;
  metricParts.forEach(([symbol, label], metricIndex) => {
    body += '<g class="' + anim.cls("fade", 1.2 + metricIndex * 0.15, 10.6) + '">' +
      txt(x, metricsY, symbol, 12, "accent", 700) +
      txt(x + 18, metricsY, label, 11, "muted", 400) +
      "</g>";
    x += 18 + label.length * 7.1 + 28;
  });

  project.tags.forEach((tag, tagIndex) => {
    const width = tag.length * 7.2 + 18;
    body += '<g class="' + anim.cls("pop", 1.5 + tagIndex * 0.12, 10.6) + '">' +
      rect(x, metricsY - 16, width, 22, 5, theme.tile, theme.border) +
      txt(x + width / 2, metricsY - 1, tag, 10, "muted", 400, 'text-anchor="middle"') +
      "</g>";
    x += width + 7;
  });
  if (x > 600) {
    // Keep the project metadata compact if a repository has many technology tags.
  }
  return { width: 630, height: 224, body, anim, label: project.name + ": " + project.description };
}

async function link(theme, item) {
  const anim = new Anim(10);
  let body = '<g class="' + anim.cls("pop", 0.2, 8.6) + '">' +
    icon(item.icon, theme, theme.card, 36, 28, 32) + "</g>";
  body += '<text x="84" y="50" font-size="18" class="b ' + anim.cls("slide", 0.4, 8.7) + '">' + esc(item.label) + "</text>";
  body += '<text x="84" y="74" font-size="12" class="m ' + anim.cls("slide", 0.5, 8.7) + '">' + esc(item.handle) + "</text>";
  for (let i = 0; i < 3; i++) {
    body += '<rect x="' + (334 + i * 14) +
      '" y="45" width="10" height="10" rx="2" fill="' +
      theme.sq[i + 2] + '" class="' + anim.cls("pop", 0.7 + i * 0.1, 8.8) + '"/>';
  }
  return { width: 410, height: 100, body, anim, label: item.label + ": " + item.handle };
}

async function footer(theme) {
  const anim = new Anim(10);
  const command = "git push origin main";
  const length = 48;
  let body = '<text x="40" y="52" font-size="16" class="b a">$</text>';
  [...command].forEach((character, index) => {
    if (character !== " ") {
      body += '<text x="' + (58 + index * 9.6) + '" y="52" font-size="16" class="' +
        anim.cls("fade", 0.3 + index * 0.06, 8.6) + '">' + esc(character) + "</text>";
    }
  });
  for (let index = 0; index < length; index++) {
    const x = 40 + index * 22;
    body += rect(x, 76, 18, 18, 4, theme.sq[0]);
    body += '<rect x="' + x + '" y="76" width="18" height="18" rx="4" fill="' +
      theme.sq[index < length / 2 ? 3 : 4] + '" class="' +
      anim.cls("pop", 1.9 + index * 0.045, 8.6) + '"/>';
  }
  for (let percent = 0; percent <= 10; percent++) {
    const start = 1.9 + (percent / 10) * length * 0.045;
    body += '<text x="1100" y="91" font-size="14" class="m ' +
      anim.cls("fade", start, percent === 10 ? 8.6 : start + 0.2) + '">' + (percent * 10) + "%</text>";
  }
  body += '<text x="40" y="136" font-size="16" class="b a ' +
    anim.cls("rise", 4.4, 8.6) + '">Everything up-to-date</text>';
  return { width: 1280, height: 172, body, anim, label: "git push origin main: Everything up-to-date" };
}

async function renderPair(name, title, draw, animated = true) {
  for (const mode of ["light", "dark"]) {
    const theme = THEMES[mode];
    const output = await draw(theme);
    const anim = output.anim ?? new Anim(12);
    const svg = await svgCard({
      width: output.width,
      height: output.height,
      theme,
      title: output.label ?? title,
      body: output.body,
      anim,
      defs: output.defs ?? ""
    });
    await writeFile(new URL(name + "-" + mode + ".svg", CARDS), svg);
  }
}

const pixels = await facePixels();
await animatedPortrait(pixels);
await renderPair("header", config.fullName + ": " + config.role, async (theme) => {
  const output = await header(theme, pixels);
  return { width: 1280, height: 420, body: output.body, defs: output.defs, anim: output.anim };
});
await renderPair("about", "About me as a git log", about);
await renderPair("stack", "Technology stack", stack);
await renderPair("stats", "GitHub statistics", stats);
await renderPair("languages", "Programming language distribution", languages);
await renderPair("streak", "Contribution activity", streak);
await renderPair("opensource", "Recent open-source pull requests", openSource);
await renderPair("projects", "Selected projects", projectsHeading);
for (let index = 0; index < config.projects.length; index++) {
  const projectConfig = config.projects[index];
  await renderPair("project-" + (index + 1), projectConfig.name,
    (theme) => project(theme, projectConfig, index));
}
for (let index = 0; index < config.links.length; index++) {
  const linkConfig = config.links[index];
  await renderPair("link-" + (index + 1), linkConfig.label,
    (theme) => link(theme, linkConfig));
}
await renderPair("footer", "Profile footer", footer);

const picture = (name, alt, width) =>
  '<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/' +
  name + '-dark.svg"><img src="profile/cards/' + name + '-light.svg" width="' +
  width + '" alt="' + esc(alt) + '"></picture>';
const linked = (url, inner) => '<a href="' + esc(url) + '">' + inner + "</a>";
const rows = (items, perRow) => {
  const result = [];
  for (let index = 0; index < items.length; index += perRow) {
    result.push(items.slice(index, index + perRow));
  }
  return result;
};

const readme = [
  "<!-- Generated by profile/render.mjs. Edit profile/config.json, then push: the cards redraw themselves. -->",
  '<div align="center">',
  "",
  picture("header", config.fullName + ": " + config.role, "100%"),
  picture("about", "About me, as a git log", "100%"),
  "",
  '<img src="profile/portrait.gif" width="360" alt="Animated sapphire-blue pixel portrait of Mohamed">',
  '<br><sub>BUILD / SHIP / REPEAT</sub>',
  "",
  picture("stack", "Technology stack", "100%"),
  picture("stats", "GitHub statistics", "49%") + " " + picture("languages", "Languages", "49%"),
  picture("streak", "Contribution activity", "100%"),
  picture("opensource", "Recent open-source pull requests", "100%"),
  picture("projects", "Selected projects", "100%"),
  ...rows(config.projects.map((projectConfig, index) =>
    linked(projectConfig.url, picture("project-" + (index + 1),
      projectConfig.name + ": " + projectConfig.description, "49%"))
  ), 2).map((row) => row.join(" ")),
  "",
  ...rows(config.links.map((linkConfig, index) =>
    linked(linkConfig.url, picture("link-" + (index + 1),
      linkConfig.label + ": " + linkConfig.handle, "32%"))
  ), 3).map((row) => row.join(" ")),
  "",
  picture("footer", "git push origin main: Everything up-to-date", "100%"),
  "",
  "</div>",
  ""
].join("\n");

await writeFile(new URL("README.md", ROOT), readme);
console.log("Rendered " + (9 + config.projects.length + config.links.length) +
  " light/dark card pairs and README.md.");
