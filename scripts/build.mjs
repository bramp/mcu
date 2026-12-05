import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, "dist");

const STATIC_FILES = [
  "index.html",
  "film.html",
  "abc.html",
  "netflix.html",
  "disney.html",
  "all.html",
  "common.css",
  "chart.js",
  "narrative.js",
  "film.json",
  "abc.json",
  "netflix.json",
  "disney.json",
  "all.json",
];

export function build(rootDir = ROOT, distDir = DIST) {
  rmSync(distDir, { recursive: true, force: true });
  mkdirSync(distDir, { recursive: true });

  const copied = [];
  for (const file of STATIC_FILES) {
    const src = path.join(rootDir, file);
    if (existsSync(src)) {
      cpSync(src, path.join(distDir, file));
      copied.push(file);
    }
  }

  // Bundle local D3 v7 UMD build from node_modules (tracked by Dependabot).
  const d3Src = path.join(rootDir, "node_modules", "d3", "dist", "d3.min.js");
  if (existsSync(d3Src)) {
    cpSync(d3Src, path.join(distDir, "d3.min.js"));
    copied.push("d3.min.js");
  }

  return copied;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const copied = build();
  console.log(`Built dist/ with ${copied.length} files: ${copied.join(", ")}`);
}
