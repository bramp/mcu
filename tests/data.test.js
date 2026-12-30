import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cssName, filterDataset, isTvEntry, wrangle } from "../chart.js";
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

describe("chart helpers", () => {
  it("normalizes series names to CSS classes", () => {
    expect(cssName("Agents of S.H.I.E.L.D.")).toBe("agents-of-shield");
    expect(cssName("Guardians of the Galaxy")).toBe("guardians-of-the-galaxy");
    expect(cssName("The Fantastic Four")).toBe("the-fantastic-four");
  });

  it("wrangles dataset titles and shares character object references", () => {
    const sample = {
      characters: [{ name: "Iron Man", mainseries: "Iron Man" }],
      films: [
        {
          name: "Iron Man: Armored",
          series: "Iron Man",
          characters: ["Iron Man"],
        },
        {
          name: "Daredevil (Season 1)",
          series: "Daredevil",
          characters: ["Iron Man"],
        },
      ],
    };
    const films = wrangle(sample);
    expect(films[0].title).toEqual(["Iron Man", "Armored"]);
    expect(films[1].title).toEqual(["Daredevil", "(Season 1)"]);
    expect(films[0].characters[0]).toBe(films[1].characters[0]);
  });

  it("filters dataset by saga, single phase, and minimum appearances", () => {
    const raw = JSON.parse(
      readFileSync(path.join(REPO_ROOT, "film.json"), "utf8")
    );
    const infinity = filterDataset(raw, {
      phaseFilter: "infinity",
      minAppearances: 2,
    });
    expect(infinity.films.every((f) => f.phase >= 1 && f.phase <= 3)).toBe(
      true
    );
    expect(infinity.characters.every((c) => c.films >= 2)).toBe(true);

    const multiverse = filterDataset(raw, {
      phaseFilter: "multiverse",
      minAppearances: 2,
    });
    expect(multiverse.films.every((f) => f.phase >= 4 && f.phase <= 6)).toBe(
      true
    );
    expect(multiverse.characters.some((c) => c.name === "Yelena Belova")).toBe(
      true
    );

    const core = filterDataset(raw, {
      phaseFilter: "all",
      minAppearances: 8,
    });
    expect(core.characters.length).toBeGreaterThan(0);
    expect(core.characters.length).toBeLessThan(raw.characters.length);
    expect(core.characters.every((c) => c.films >= 8)).toBe(true);
  });

  it("distinguishes films from Disney+ / TV entries", () => {
    expect(isTvEntry({ series: "Iron Man", wiki: "Iron Man (film)" })).toBe(
      false
    );
    expect(isTvEntry({ series: "WandaVision", wiki: "WandaVision" })).toBe(
      true
    );
    expect(
      isTvEntry({
        series: "Guardians of the Galaxy",
        wiki: "The Guardians of the Galaxy Holiday Special",
      })
    ).toBe(true);
    expect(
      isTvEntry({ series: "Daredevil", season: 1, wiki: "Daredevil" })
    ).toBe(true);
  });
});

describe("static site build", () => {
  it("copies expected static assets and D3 v7 into dist directory", () => {
    const outDir = mkdtempSync(path.join(tmpdir(), "mcu-build-test-"));
    try {
      const copied = build(REPO_ROOT, outDir);
      for (const expected of [
        "index.html",
        "film.html",
        "all.html",
        "disney.html",
        "abc.html",
        "netflix.html",
        "common.css",
        "chart.js",
        "narrative.js",
        "d3.min.js",
        "og-image.jpg",
        "film.json",
        "disney.json",
        "all.json",
        "abc.json",
        "netflix.json",
        "sitemap.xml",
      ]) {
        expect(copied).toContain(expected);
        expect(existsSync(path.join(outDir, expected))).toBe(true);
      }

      expect(existsSync(path.join(outDir, "fetch.py"))).toBe(false);
      expect(existsSync(path.join(outDir, "package.json"))).toBe(false);

      // Verify content-hash cache-busting query strings are injected and consistent.
      const builtFilmHtml = readFileSync(
        path.join(outDir, "film.html"),
        "utf8"
      );
      const builtChartJs = readFileSync(path.join(outDir, "chart.js"), "utf8");
      expect(builtFilmHtml).toMatch(/common\.css\?v=[0-9a-f]{8}/);
      expect(builtFilmHtml).toMatch(/d3\.min\.js\?v=[0-9a-f]{8}/);
      expect(builtFilmHtml).toMatch(/\.\/chart\.js\?v=[0-9a-f]{8}/);
      expect(builtFilmHtml).toMatch(/\.\/narrative\.js\?v=[0-9a-f]{8}/);
      expect(builtFilmHtml).toMatch(/film\.json\?v=[0-9a-f]{8}/);
      expect(builtFilmHtml).toMatch(
        /property="og:image"\s+content="https:\/\/bramp\.net\/mcu\/og-image\.jpg"/
      );
      expect(builtChartJs).toMatch(/\.\/narrative\.js\?v=[0-9a-f]{8}/);

      // Verify every HTML page declares its canonical URL.
      const expectedUrls = [
        ["index.html", "https://bramp.net/mcu/"],
        ["film.html", "https://bramp.net/mcu/film.html"],
        ["all.html", "https://bramp.net/mcu/all.html"],
        ["disney.html", "https://bramp.net/mcu/disney.html"],
        ["abc.html", "https://bramp.net/mcu/abc.html"],
        ["netflix.html", "https://bramp.net/mcu/netflix.html"],
      ];
      for (const [file, url] of expectedUrls) {
        const html = readFileSync(path.join(outDir, file), "utf8");
        expect(html).toContain(`<link rel="canonical" href="${url}" />`);
        expect(html).toContain(`<meta property="og:url" content="${url}" />`);
      }

      // Verify generated sitemap.xml lists all 6 URLs with W3C Datetime lastmod.
      const sitemapXml = readFileSync(path.join(outDir, "sitemap.xml"), "utf8");
      expect(sitemapXml).toContain(
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
      );
      expect(sitemapXml).not.toContain("<priority>");
      expect(sitemapXml).not.toContain("<changefreq>");
      const urlBlocks = [...sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g)];
      expect(urlBlocks).toHaveLength(expectedUrls.length);
      for (const [, url] of expectedUrls) {
        const block = urlBlocks.find((m) => m[1].includes(`<loc>${url}</loc>`));
        expect(block, `missing sitemap entry for ${url}`).toBeTruthy();
        const lastmodMatch = block[1].match(/<lastmod>([^<]+)<\/lastmod>/);
        expect(lastmodMatch, `missing <lastmod> for ${url}`).toBeTruthy();
        expect(lastmodMatch[1]).toMatch(
          /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/
        );
      }
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
