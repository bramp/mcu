import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, "dist");

const HTML_FILES = [
  "index.html",
  "film.html",
  "abc.html",
  "netflix.html",
  "disney.html",
  "all.html",
];

const ASSET_FILES = [
  "common.css",
  "narrative.js",
  "chart.js",
  "og-image.jpg",
  "film.json",
  "abc.json",
  "netflix.json",
  "disney.json",
  "all.json",
];

function shortHash(filePath) {
  return createHash("sha256")
    .update(readFileSync(filePath))
    .digest("hex")
    .slice(0, 8);
}

export function build(rootDir = ROOT, distDir = DIST) {
  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });

  const copied = [];
  const hashes = new Map();

  // Copy non-HTML assets first so we can compute content hashes for cache-busting.
  for (const file of ASSET_FILES) {
    const src = path.join(rootDir, file);
    if (existsSync(src)) {
      const dest = path.join(distDir, file);
      cpSync(src, dest);
      copied.push(file);
    }
  }

  // Bundle local D3 v7 UMD build from node_modules (tracked by Dependabot).
  const d3Src = path.join(rootDir, "node_modules", "d3", "dist", "d3.min.js");
  if (existsSync(d3Src)) {
    const d3Dest = path.join(distDir, "d3.min.js");
    cpSync(d3Src, d3Dest);
    copied.push("d3.min.js");
    hashes.set("d3.min.js", shortHash(d3Dest));
  }

  // Hash static assets except chart.js (which imports narrative.js).
  for (const file of copied) {
    if (file === "chart.js" || file === "d3.min.js") continue;
    hashes.set(file, shortHash(path.join(distDir, file)));
  }

  // Rewrite ./narrative.js import inside dist/chart.js, then hash dist/chart.js.
  const chartDest = path.join(distDir, "chart.js");
  if (existsSync(chartDest)) {
    const narrativeHash = hashes.get("narrative.js");
    if (narrativeHash) {
      const updated = readFileSync(chartDest, "utf8").replaceAll(
        '"./narrative.js"',
        `"./narrative.js?v=${narrativeHash}"`
      );
      writeFileSync(chartDest, updated, "utf8");
    }
    hashes.set("chart.js", shortHash(chartDest));
  }

  // Copy HTML files with ?v=<hash> cache-busting appended to asset URLs.
  for (const file of HTML_FILES) {
    const src = path.join(rootDir, file);
    if (!existsSync(src)) continue;
    let html = readFileSync(src, "utf8");
    for (const [asset, hash] of hashes.entries()) {
      const escaped = asset.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(["'](?:\\./)?${escaped})(["'])`, "g");
      html = html.replace(re, `$1?v=${hash}$2`);
    }
    writeFileSync(path.join(distDir, file), html, "utf8");
    copied.push(file);
  }

  return copied;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const copied = build();
  console.log(`Built dist/ with ${copied.length} files: ${copied.join(", ")}`);
}
