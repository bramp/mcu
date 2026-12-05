// Marvel Cinematic Universe Timeline
// By Andrew Brampton (bramp.net)

import { narrative as narrativeLayout } from "./narrative.js";

const movieWidth = 15; // Horizontal width of movies
const labelSize = [100, 15];
const textHeight = 15;
const scenePadding = [5, movieWidth / 2, textHeight, movieWidth / 2];

export function cssName(name) {
  return name.toLowerCase().replace(/\s+/g, "-").replace(/\./g, "");
}

export function wrangle(data) {
  const charactersCache = new Map();
  const re = /(.+)\s*(\(.+\))/;

  function findCharacterByName(name) {
    if (!charactersCache.has(name)) {
      const found = data.characters.find(
        (character) => character.name === name
      );
      charactersCache.set(name, found ? { ...found } : undefined);
    }
    return charactersCache.get(name);
  }

  return data.films.map((film) => {
    const matches = film.name.match(re);
    const title = matches
      ? [matches[1].trim(), matches[2]]
      : film.name.split(": ", 2);

    return {
      ...film,
      title,
      characters: film.characters
        .map((name) => findCharacterByName(name))
        .filter(Boolean),
    };
  });
}

function measureTextWidths(svg, characters) {
  const unmeasured = characters.filter((c) => !c.width);
  if (unmeasured.length === 0) {
    return;
  }

  // Prefer Canvas 2D text measurement to avoid synchronous SVG layout reflows.
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext ? canvas.getContext("2d") : null;
  if (ctx) {
    ctx.font = "12px Helvetica, Arial, sans-serif";
    for (const character of unmeasured) {
      character.width = Math.ceil(ctx.measureText(character.name).width) + 10;
    }
    return;
  }

  // Batched SVG fallback (one append pass, one read pass, one remove pass).
  const tempNodes = unmeasured.map((character) => ({
    character,
    node: svg
      .append("text")
      .attr("opacity", 0)
      .attr("class", "temp")
      .text(character.name)
      .node(),
  }));
  for (const { character, node } of tempNodes) {
    character.width = node.getComputedTextLength() + 10;
  }
  svg.selectAll("text.temp").remove();
}

/**
 * Appends two overlapping text elements to the container so the back text
 * creates a white halo around the front label.
 */
function outlineText(parent) {
  const g = parent.append("g");
  g.append("text").attr("class", "outline");
  g.append("text");
  return g;
}

export async function loadNarrative(file) {
  const dataPromise = fetch(file, {
    mode: "cors",
    credentials: "same-origin",
  }).then((res) => {
    if (!res.ok) {
      throw new Error(`Failed to load ${file}: ${res.status}`);
    }
    return res.json();
  });

  const container = d3.select("#chart-container").empty()
    ? d3.select("body")
    : d3.select("#chart-container");

  const svg = container
    .append("svg")
    .attr("xmlns", "http://www.w3.org/2000/svg")
    .attr("id", "narrative-chart");

  const response = await dataPromise;
  const films = wrangle(response);
  let lastLayout = null;

  function dimAll(value) {
    films.forEach((film) => {
      film._dim = value;
      film.characters.forEach((character) => {
        character._dim = value;
      });
    });
  }

  function highlightCharacter(character) {
    dimAll(true);
    character._dim = false;
    character.appearances.forEach((appearance) => {
      appearance.scene._dim = false;
    });
    updateStyles();
  }

  function highlightFilm(film) {
    dimAll(true);
    film._dim = false;
    film.characters.forEach((character) => {
      character._dim = false;
    });
    updateStyles();
  }

  function clearHighlight() {
    dimAll(false);
    updateStyles();
    const searchInput = document.getElementById("character-search");
    if (searchInput) {
      searchInput.value = "";
    }
  }

  svg.on("click", () => {
    clearHighlight();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      clearHighlight();
    }
  });

  function updateStyles() {
    svg.selectAll("path.link").classed("dim", (d) => Boolean(d.character._dim));

    svg
      .selectAll("g.intro")
      .attr(
        "class",
        (intro) =>
          `intro s-${cssName(intro.character.mainseries)}${intro.character._dim ? " dim" : ""}`
      );

    svg
      .selectAll("g.movie")
      .selectAll("rect")
      .classed("dim", (film) => Boolean(film._dim));

    svg
      .selectAll("g.movie")
      .selectAll("text")
      .attr("class", function (film) {
        const isOutline = d3.select(this).classed("outline");
        return `${isOutline ? "outline" : ""}${film._dim ? (isOutline ? " dim" : "dim") : ""}`;
      });

    svg
      .selectAll("g.movie")
      .selectAll("circle")
      .classed("dim", (appearance) => Boolean(appearance.character._dim));
  }

  function draw() {
    const suggestedWidth = films.length * movieWidth * 6;
    const suggestedHeight = Math.max(800, response.characters.length * 18);

    const uniqueCharacters = new Set();
    films.forEach((film) => {
      delete film.x;
      delete film.y;
      delete film.start;
      delete film.duration;

      film.textHeight = film.title.length * textHeight;
      film.padding = scenePadding.slice(0);
      film.padding[0] += film.textHeight;

      film.characters.forEach((character) => {
        delete character.x;
        delete character.y;
        uniqueCharacters.add(character);
      });
    });

    measureTextWidths(svg, [...uniqueCharacters]);

    const layout = narrativeLayout()
      .scenes(films)
      .size([suggestedWidth, suggestedHeight])
      .pathSpace(labelSize[1])
      .groupMargin(0)
      .labelSize(labelSize)
      .scenePadding(scenePadding)
      .labelPosition("left")
      .layout();

    lastLayout = layout;

    const [extentW, extentH] = layout.extent();
    svg
      .attr("width", Math.ceil(extentW + 80))
      .attr("height", Math.ceil(extentH + 60));

    drawLinks(svg, layout);
    drawIntros(svg, layout);
    drawMovies(svg, layout);
    drawAppearances(svg);
    drawCopyright(svg, layout);
  }

  function drawLinks(root, layout) {
    const links = root
      .selectAll("path.link")
      .data(layout.links())
      .join((enter) =>
        enter
          .append("path")
          .attr("class", "link")
          .on("click", (event, link) => {
            highlightCharacter(link.character);
            event.stopPropagation();
          })
      );

    links
      .attr("d", layout.link())
      .attr("class", (d) => `link${d.character._dim ? " dim" : ""}`);
  }

  function drawIntros(root, layout) {
    const intros = root
      .selectAll("g.intro")
      .data(layout.introductions(), (intro) => intro.character.name)
      .join((enter) => {
        const g = enter
          .append("g")
          .attr("class", "intro")
          .attr(
            "transform",
            (intro) =>
              `translate(${Math.round(intro.x)},${Math.round(intro.y)})`
          )
          .on("mouseenter", function () {
            d3.select(this).raise();
          })
          .on("click", (event, intro) => {
            highlightCharacter(intro.character);
            event.stopPropagation();
          });

        g.append("rect")
          .attr("y", -4)
          .attr("x", -4)
          .attr("width", 4)
          .attr("height", 8);

        outlineText(g)
          .selectAll("text")
          .attr("text-anchor", "end")
          .attr("y", "4px")
          .attr("x", "-8px");

        return g;
      });

    intros
      .attr(
        "class",
        (intro) =>
          `intro s-${cssName(intro.character.mainseries)}${intro.character._dim ? " dim" : ""}`
      )
      .attr(
        "transform",
        (intro) => `translate(${Math.round(intro.x)},${Math.round(intro.y)})`
      )
      .selectAll("text")
      .text((intro) => intro.character.name);
  }

  function drawMovies(root, layout) {
    const verticalPadding = 5;

    const transform = (film) => {
      const x = Math.round(film.x) + 0.5;
      const y = Math.round(film.y) + 0.5;
      return `translate(${x},${y})`;
    };

    const movies = root
      .selectAll("g.movie")
      .data(layout.scenes(), (scene) => scene.name)
      .join((enter) => {
        const g = enter
          .append("g")
          .attr("class", "movie")
          .attr("transform", transform)
          .on("mouseenter", function () {
            d3.select(this).raise();
          })
          .on("click", (event, film) => {
            highlightFilm(film);
            event.stopPropagation();
          });

        outlineText(g).selectAll("text").attr("text-anchor", "middle");

        g.append("rect")
          .attr("x", 0)
          .attr("y", (scene) => scene.padding[0] - verticalPadding)
          .attr("rx", 3)
          .attr("ry", 3);

        return g;
      });

    movies
      .attr(
        "class",
        (scene) =>
          `movie s-${cssName(scene.series)}${scene.phase ? ` p${scene.phase}` : ""}`
      )
      .attr("transform", transform);

    movies
      .selectAll("rect")
      .attr("width", movieWidth)
      .attr(
        "height",
        (film) =>
          film.height - film.padding[0] - film.padding[2] + 2 * verticalPadding
      )
      .attr("class", (film) => (film._dim ? "dim" : ""));

    const text = movies.selectAll("text").attr("class", function (film) {
      if (d3.select(this).classed("outline")) {
        return `outline${film._dim ? " dim" : ""}`;
      }
      return film._dim ? "dim" : "";
    });

    text
      .selectAll("tspan")
      .data((scene) => scene.title)
      .join("tspan")
      .text((title) => title)
      .attr("x", `${movieWidth / 2}px`)
      .attr("y", (_title, i) => i * textHeight + 10);
  }

  function drawAppearances(root) {
    root
      .selectAll("g.movie")
      .selectAll("circle")
      .data((scene) => scene.appearances)
      .join("circle")
      .attr("r", 3)
      .attr("class", (appearance) => (appearance.character._dim ? "dim" : ""))
      .attr("cx", (appearance) => appearance.x)
      .attr("cy", (appearance) => appearance.y);
  }

  function drawCopyright(root, layout) {
    const [, extentH] = layout.extent();
    const x = 20;
    const y = Math.ceil(extentH + 18);

    const copyright = root
      .selectAll("a.copyright-link")
      .data([layout])
      .join((enter) => {
        const a = enter
          .append("a")
          .attr("class", "copyright-link")
          .attr("href", "https://blog.bramp.net/post/2018/04/08/the-mcu/");

        const text = outlineText(a)
          .attr("class", "copyright")
          .attr("transform", `translate(${x},${y})`)
          .selectAll("text");

        text
          .append("tspan")
          .text("Marvel Cinematic Universe — Character Timeline");
        text
          .append("tspan")
          .attr("x", "0")
          .attr("dy", "1.4em")
          .text("By Andrew Brampton (bramp.net) · 2018–2026");

        return a;
      });

    copyright.select("g.copyright").attr("transform", `translate(${x},${y})`);
  }

  draw();

  // Wire optional character search and reset controls in the header bar.
  const datalist = document.getElementById("character-list");
  const searchInput = document.getElementById("character-search");
  const resetBtn = document.getElementById("reset-highlight");

  if (datalist && lastLayout) {
    const sortedNames = lastLayout
      .characters()
      .map((c) => c.name)
      .sort((a, b) => a.localeCompare(b));
    datalist.replaceChildren(
      ...sortedNames.map((name) => {
        const option = document.createElement("option");
        option.value = name;
        return option;
      })
    );
  }

  if (searchInput && lastLayout) {
    searchInput.addEventListener("input", () => {
      const query = searchInput.value.trim().toLowerCase();
      if (!query) {
        clearHighlight();
        return;
      }
      const match = lastLayout
        .characters()
        .find((c) => c.name.toLowerCase() === query);
      if (match) {
        highlightCharacter(match);
        const scrollEl = document.getElementById("chart-container");
        if (scrollEl && match.introduction) {
          scrollEl.scrollTo({
            left: Math.max(0, match.introduction.x - 240),
            top: Math.max(0, match.introduction.y - 200),
            behavior: "smooth",
          });
        }
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      clearHighlight();
    });
  }
}
