import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { narrative as narrativeLayout } from "../narrative.js";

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

  return narrativeLayout()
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
    const layout = runNarrative("film.json");
    const links = layout
      .links()
      .filter((l) => l.source.scene && l.target.scene);
    const introLinks = layout
      .links()
      .filter((l) => !l.source.scene && l.target.scene);

    let totalDy = 0;
    let captainMarvelDy = null;
    for (const link of links) {
      const dy = Math.abs(
        link.target.scene.y +
          link.target.y -
          (link.source.scene.y + link.source.y)
      );
      totalDy += dy;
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

    const f4MaxDy = Math.max(
      ...links
        .filter((l) => l.source.scene.name.includes("Fantastic 4"))
        .map((l) =>
          Math.abs(
            l.target.scene.y + l.target.y - (l.source.scene.y + l.source.y)
          )
        )
    );

    // Compact height, low total travel, flat Fantastic 4 -> Doomsday & straight intros.
    expect(layout.extent()[1]).toBeLessThan(1200);
    expect(totalDy).toBeLessThan(35000);
    expect(captainMarvelDy).not.toBeNull();
    expect(captainMarvelDy).toBeLessThan(400);
    expect(f4MaxDy).toBeLessThan(50);
    expect(gotgIntroDy).toBe(0);
  });

  it("handles alphabetically sorted character appearances without hanging", () => {
    const layout = runNarrative("film.json", { sortAlphabetically: true });
    expect(layout.scenes().length).toBeGreaterThan(0);
    expect(layout.links().length).toBeGreaterThan(0);
  });

  for (const filename of [
    "film.json",
    "disney.json",
    "all.json",
    "abc.json",
    "netflix.json",
  ]) {
    it(`produces non-overlapping, straight introduction labels for ${filename}`, () => {
      const layout = runNarrative(filename);
      const intros = layout.introductions();
      expect(layout.scenes().length).toBeGreaterThan(0);
      expect(intros.length).toBeGreaterThan(0);

      for (let i = 0; i < intros.length; i++) {
        for (let j = i + 1; j < intros.length; j++) {
          const a = intros[i].bounds();
          const b = intros[j].bounds();
          const overlaps = !(
            a[1][0] <= b[0][0] ||
            b[1][0] <= a[0][0] ||
            a[1][1] <= b[0][1] ||
            b[1][1] <= a[0][1]
          );
          expect(
            overlaps,
            `${intros[i].character.name} overlaps ${intros[j].character.name}`
          ).toBe(false);
        }
      }
    });
  }
});
