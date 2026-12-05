import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { build } from "../scripts/build.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

describe("committed datasets", () => {
  for (const filename of [
    "film.json",
    "disney.json",
    "all.json",
    "abc.json",
    "netflix.json",
  ]) {
    it(`${filename} has valid structure and referential integrity`, () => {
      const raw = readFileSync(path.join(REPO_ROOT, filename), "utf8");
      const data = JSON.parse(raw);

      expect(Array.isArray(data.characters)).toBe(true);
      expect(Array.isArray(data.films)).toBe(true);
      expect(data.characters.length).toBeGreaterThan(0);
      expect(data.films.length).toBeGreaterThan(0);

      const charNames = new Set(data.characters.map((c) => c.name));
      expect(charNames.size).toBe(data.characters.length);

      for (const film of data.films) {
        expect(typeof film.name).toBe("string");
        expect(typeof film.series).toBe("string");
        expect(Array.isArray(film.characters)).toBe(true);
        for (const character of film.characters) {
          expect(charNames.has(character)).toBe(true);
        }
      }
    });
  }
});

describe("static site build", () => {
  it("copies expected static assets into dist directory", () => {
    const outDir = mkdtempSync(path.join(tmpdir(), "mcu-build-test-"));
    try {
      const copied = build(REPO_ROOT, outDir);
      expect(copied).toContain("film.html");
      expect(copied).toContain("abc.html");
      expect(copied).toContain("netflix.html");
      expect(copied).toContain("chart.js");
      expect(copied).toContain("narrative.js");
      expect(copied).toContain("film.json");
      expect(copied).toContain("disney.json");
      expect(copied).toContain("all.json");

      expect(existsSync(path.join(outDir, "film.html"))).toBe(true);
      expect(existsSync(path.join(outDir, "fetch.py"))).toBe(false);
      expect(existsSync(path.join(outDir, "package.json"))).toBe(false);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
