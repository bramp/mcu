import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

function runNarrative(filename, { sortAlphabetically = false } = {}) {
  const data = JSON.parse(readFileSync(path.join(REPO_ROOT, filename), "utf8"));
  const charMap = new Map(
    data.characters.map((c) => [
      c.name,
      { ...c, width: c.name.length * 7 + 10 },
    ])
  );
  const films = data.films.map((f) => {
    const title = f.name.includes("(")
      ? [f.name.split("(")[0].trim(), "(" + f.name.split("(")[1]]
      : f.name.split(": ", 2);
    const names = sortAlphabetically ? [...f.characters].sort() : f.characters;
    return {
      ...f,
      title,
      padding: [5 + title.length * 15, 7.5, 15, 7.5],
      characters: names.map((name) => charMap.get(name)),
    };
  });

  const d3 = {
    layout: {},
    interpolateNumber: (a, b) => (t) => a * (1 - t) + b * t,
    min: (arr, fn) => Math.min(...arr.map(fn)),
    max: (arr, fn) => Math.max(...arr.map(fn)),
  };

  const code = readFileSync(path.join(REPO_ROOT, "narrative.js"), "utf8");
  vm.runInNewContext(code, { d3 });

  return d3.layout
    .narrative()
    .scenes(films)
    .size([films.length * 15 * 6, 1600])
    .pathSpace(15)
    .groupMargin(0)
    .labelSize([100, 15])
    .scenePadding([5, 7.5, 15, 7.5])
    .labelPosition("left")
    .layout();
}

describe("narrative layout optimization", () => {
  it("minimizes vertical movement on film.json while preserving straight intro lanes", () => {
    const narrative = runNarrative("film.json");
    const links = narrative
      .links()
      .filter((l) => l.source.scene && l.target.scene);
    const introLinks = narrative
      .links()
      .filter((l) => !l.source.scene && l.target.scene);

    let totalDy = 0;
    let maxDy = 0;
    let captainMarvelDy = null;
    for (const link of links) {
      const dy = Math.abs(
        link.target.scene.y +
          link.target.y -
          (link.source.scene.y + link.source.y)
      );
      totalDy += dy;
      if (dy > maxDy) maxDy = dy;
      if (link.character.name === "Captain Marvel") {
        captainMarvelDy = dy;
      }
    }

    const gotgIntroDy = introLinks
      .filter((l) => l.target.scene.name === "Guardians of the Galaxy")
      .reduce(
        (sum, l) => sum + Math.abs(l.target.scene.y + l.target.y - l.source.y),
        0
      );

    // Previously totalDy was ~25,387px and Captain Marvel plunged 585px to the bottom.
    expect(totalDy).toBeLessThan(20000);
    expect(maxDy).toBeLessThan(420);
    expect(captainMarvelDy).not.toBeNull();
    expect(captainMarvelDy).toBeLessThan(80);
    // Guardians of the Galaxy intros stay clean and straight in their own lane.
    expect(gotgIntroDy).toBeLessThan(200);
  });

  it("handles alphabetically sorted character appearances without hanging", () => {
    const narrative = runNarrative("film.json", { sortAlphabetically: true });
    expect(narrative.scenes().length).toBeGreaterThan(0);
    expect(narrative.links().length).toBeGreaterThan(0);
  });

  for (const filename of ["abc.json", "netflix.json"]) {
    it(`produces valid, bounded layout for ${filename}`, () => {
      const narrative = runNarrative(filename);
      const links = narrative
        .links()
        .filter((l) => l.source.scene && l.target.scene);
      const maxDy = Math.max(
        ...links.map((l) =>
          Math.abs(l.target.scene.y + l.target.y - linkY(l.source))
        )
      );
      expect(maxDy).toBeLessThan(250);
    });
  }
});

function linkY(node) {
  return node.scene.y + node.y;
}
