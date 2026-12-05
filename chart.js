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

export function filterDataset(
  data,
  { phaseFilter = "all", minAppearances = 2 } = {}
) {
  const matchingFilms = data.films.filter((film) => {
    if (phaseFilter === "all" || !film.phase) {
      return true;
    }
    if (phaseFilter === "infinity") {
      return film.phase >= 1 && film.phase <= 3;
    }
    if (phaseFilter === "multiverse") {
      return film.phase >= 4 && film.phase <= 6;
    }
    return String(film.phase) === String(phaseFilter);
  });

  const counts = new Map();
  for (const film of matchingFilms) {
    for (const name of film.characters) {
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }

  const keepNames = new Set(
    [...counts.entries()]
      .filter(([, count]) => count >= minAppearances)
      .map(([name]) => name)
  );

  const films = matchingFilms
    .map((film) => ({
      ...film,
      characters: film.characters.filter((name) => keepNames.has(name)),
    }))
    .filter((film) => film.characters.length > 0);

  const characters = data.characters
    .filter((c) => keepNames.has(c.name))
    .map((c) => ({ ...c, films: counts.get(c.name) || c.films }));

  return { characters, films };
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

function createTooltip() {
  let el = document.getElementById("chart-tooltip");
  if (!el) {
    el = document.createElement("div");
    el.id = "chart-tooltip";
    el.className = "tooltip";
    el.setAttribute("role", "tooltip");
    el.hidden = true;
    document.body.appendChild(el);
  }

  function show(event, title, meta, detail) {
    el.replaceChildren();
    const titleEl = document.createElement("div");
    titleEl.className = "tooltip-title";
    titleEl.textContent = title;
    el.appendChild(titleEl);

    if (meta) {
      const metaEl = document.createElement("div");
      metaEl.className = "tooltip-meta";
      metaEl.textContent = meta;
      el.appendChild(metaEl);
    }

    if (detail) {
      const detailEl = document.createElement("div");
      detailEl.className = "tooltip-detail";
      detailEl.textContent = detail;
      el.appendChild(detailEl);
    }

    el.hidden = false;
    move(event);
  }

  function move(event) {
    if (el.hidden) return;
    const pad = 14;
    const rect = el.getBoundingClientRect();
    let left = event.clientX + pad;
    let top = event.clientY + pad;
    if (left + rect.width > window.innerWidth - 8) {
      left = Math.max(8, event.clientX - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - 8) {
      top = Math.max(8, event.clientY - rect.height - pad);
    }
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  function hide() {
    el.hidden = true;
  }

  return { show, move, hide };
}

function enableDragPan(containerEl, tooltip) {
  if (!containerEl) return;
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startScrollLeft = 0;
  let startScrollTop = 0;

  containerEl.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    dragging = true;
    moved = false;
    startX = event.clientX;
    startY = event.clientY;
    startScrollLeft = containerEl.scrollLeft;
    startScrollTop = containerEl.scrollTop;
  });

  window.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!moved && Math.hypot(dx, dy) > 5) {
      moved = true;
      containerEl.classList.add("is-panning");
      tooltip.hide();
    }
    if (moved) {
      containerEl.scrollLeft = startScrollLeft - dx;
      containerEl.scrollTop = startScrollTop - dy;
    }
  });

  function stopDrag() {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      containerEl.classList.remove("is-panning");
      // Suppress the synthetic click right after a drag gesture.
      const suppressClick = (e) => {
        e.stopPropagation();
        e.preventDefault();
      };
      containerEl.addEventListener("click", suppressClick, {
        capture: true,
        once: true,
      });
      setTimeout(() => {
        containerEl.removeEventListener("click", suppressClick, {
          capture: true,
        });
      }, 0);
    }
  }

  window.addEventListener("pointerup", stopDrag);
  window.addEventListener("pointercancel", stopDrag);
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

  const phaseLayer = svg.append("g").attr("class", "phase-bands");
  const bodyLayer = svg.append("g").attr("class", "chart-body");
  const tooltip = createTooltip();
  enableDragPan(document.getElementById("chart-container"), tooltip);

  const rawData = await dataPromise;
  let films = [];
  let lastLayout = null;
  let phaseFilter = "all";
  let minAppearances = 2;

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
    bodyLayer
      .selectAll("path.link")
      .classed("dim", (d) => Boolean(d.character._dim));

    bodyLayer
      .selectAll("g.intro")
      .attr(
        "class",
        (intro) =>
          `intro s-${cssName(intro.character.mainseries)}${intro.character._dim ? " dim" : ""}`
      );

    bodyLayer
      .selectAll("g.movie")
      .selectAll("rect")
      .classed("dim", (film) => Boolean(film._dim));

    bodyLayer
      .selectAll("g.movie")
      .selectAll("text")
      .attr("class", function (film) {
        const isOutline = d3.select(this).classed("outline");
        return `${isOutline ? "outline" : ""}${film._dim ? (isOutline ? " dim" : "dim") : ""}`;
      });

    bodyLayer
      .selectAll("g.movie")
      .selectAll("circle")
      .classed("dim", (appearance) => Boolean(appearance.character._dim));
  }

  function characterTooltipText(character) {
    const names = character.appearances.map((a) => a.scene.name);
    const preview =
      names.length <= 5
        ? names.join(", ")
        : `${names.slice(0, 5).join(", ")} +${names.length - 5} more`;
    const meta = `${character.mainseries} · ${names.length} appearance${names.length === 1 ? "" : "s"}`;
    return { title: character.name, meta, detail: preview };
  }

  function filmTooltipText(film) {
    const parts = [film.series];
    if (film.phase) parts.push(`Phase ${film.phase}`);
    if (film.released) parts.push(film.released);
    const count = film.appearances.length;
    return {
      title: film.name,
      meta: parts.join(" · "),
      detail: `${count} recurring character${count === 1 ? "" : "s"}`,
    };
  }

  function drawPhaseBands(scenes, extentW, extentH, topOffset) {
    phaseLayer.selectAll("*").remove();
    if (!topOffset || scenes.length === 0) {
      return;
    }

    const bands = [];
    for (const scene of scenes) {
      const phase = scene.phase;
      if (!phase) continue;
      const last = bands[bands.length - 1];
      if (last && last.phase === phase) {
        last.endX = scene.x + scene.width;
      } else {
        bands.push({
          phase,
          startX: scene.x,
          endX: scene.x + scene.width,
        });
      }
    }

    if (bands.length === 0) return;

    const totalH = Math.ceil(extentH + topOffset + 60);
    const totalW = Math.ceil(extentW + 80);

    bands.forEach((band, i) => {
      const prev = bands[i - 1];
      const next = bands[i + 1];
      const left = prev ? (prev.endX + band.startX) / 2 : 0;
      const right = next ? (band.endX + next.startX) / 2 : totalW;

      if (i % 2 === 1) {
        phaseLayer
          .append("rect")
          .attr("class", "phase-bg")
          .attr("x", left)
          .attr("y", 0)
          .attr("width", Math.max(0, right - left))
          .attr("height", totalH);
      }

      if (i > 0) {
        phaseLayer
          .append("line")
          .attr("class", "phase-divider")
          .attr("x1", left)
          .attr("x2", left)
          .attr("y1", 6)
          .attr("y2", totalH - 10);
      }

      phaseLayer
        .append("text")
        .attr("class", "phase-label")
        .attr("x", (left + right) / 2)
        .attr("y", 19)
        .attr("text-anchor", "middle")
        .text(`Phase ${band.phase}`);
    });
  }

  function refreshCharacterDatalist() {
    const datalist = document.getElementById("character-list");
    if (!datalist || !lastLayout) return;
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

  function draw() {
    const filtered = filterDataset(rawData, { phaseFilter, minAppearances });
    films = wrangle(filtered);

    bodyLayer.selectAll("*").remove();
    phaseLayer.selectAll("*").remove();

    if (films.length === 0) {
      lastLayout = null;
      svg.attr("width", 500).attr("height", 120);
      bodyLayer
        .attr("transform", "translate(0,0)")
        .append("text")
        .attr("x", 24)
        .attr("y", 48)
        .attr("class", "empty-message")
        .text("No matching crossovers for the current filter.");
      return;
    }

    const suggestedWidth = films.length * movieWidth * 6;
    const suggestedHeight = Math.max(800, filtered.characters.length * 18);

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

    const scenes = layout.scenes();
    const hasPhases = scenes.some((s) => Boolean(s.phase));
    const topOffset = hasPhases ? 30 : 0;

    const [extentW, extentH] = layout.extent();
    svg
      .attr("width", Math.ceil(extentW + 80))
      .attr("height", Math.ceil(extentH + topOffset + 60));

    bodyLayer.attr("transform", `translate(0,${topOffset})`);

    drawPhaseBands(scenes, extentW, extentH, topOffset);
    drawLinks(bodyLayer, layout);
    drawIntros(bodyLayer, layout);
    drawMovies(bodyLayer, layout);
    drawAppearances(bodyLayer);
    drawCopyright(bodyLayer, layout);
    refreshCharacterDatalist();
  }

  function drawLinks(root, layout) {
    const links = root
      .selectAll("path.link")
      .data(layout.links())
      .join("path")
      .attr("class", (d) => `link${d.character._dim ? " dim" : ""}`)
      .attr("d", layout.link())
      .on("mouseenter", (event, link) => {
        const info = characterTooltipText(link.character);
        tooltip.show(event, info.title, info.meta, info.detail);
      })
      .on("mousemove", (event) => tooltip.move(event))
      .on("mouseleave", () => tooltip.hide())
      .on("click", (event, link) => {
        highlightCharacter(link.character);
        event.stopPropagation();
      });

    return links;
  }

  function drawIntros(root, layout) {
    const intros = root
      .selectAll("g.intro")
      .data(layout.introductions(), (intro) => intro.character.name)
      .join((enter) => {
        const g = enter
          .append("g")
          .attr("class", "intro")
          .on("mouseenter", function (event, intro) {
            d3.select(this).raise();
            const info = characterTooltipText(intro.character);
            tooltip.show(event, info.title, info.meta, info.detail);
          })
          .on("mousemove", (event) => tooltip.move(event))
          .on("mouseleave", () => tooltip.hide())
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
          .on("mouseenter", function (event, film) {
            d3.select(this).raise();
            const info = filmTooltipText(film);
            tooltip.show(event, info.title, info.meta, info.detail);
          })
          .on("mousemove", (event) => tooltip.move(event))
          .on("mouseleave", () => tooltip.hide())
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
      .attr("cy", (appearance) => appearance.y)
      .on("mouseenter", (event, appearance) => {
        const info = characterTooltipText(appearance.character);
        tooltip.show(event, info.title, info.meta, info.detail);
        event.stopPropagation();
      })
      .on("mousemove", (event) => tooltip.move(event))
      .on("mouseleave", () => tooltip.hide())
      .on("click", (event, appearance) => {
        highlightCharacter(appearance.character);
        event.stopPropagation();
      });
  }

  function drawCopyright(root, layout) {
    const [, extentH] = layout.extent();
    const x = 20;
    const y = Math.ceil(extentH + 18);

    const a = root
      .append("a")
      .attr("class", "copyright-link")
      .attr("href", "https://blog.bramp.net/post/2018/04/08/the-mcu/");

    const text = outlineText(a)
      .attr("class", "copyright")
      .attr("transform", `translate(${x},${y})`)
      .selectAll("text");

    text.append("tspan").text("Marvel Cinematic Universe — Character Timeline");
    text
      .append("tspan")
      .attr("x", "0")
      .attr("dy", "1.4em")
      .text("By Andrew Brampton (bramp.net) · 2018–2026");
  }

  // Populate phase filter select if dataset has phases.
  const phaseSelect = document.getElementById("phase-filter");
  const phases = [
    ...new Set(rawData.films.map((f) => f.phase).filter(Boolean)),
  ].sort((a, b) => a - b);

  if (phaseSelect && phases.length > 1) {
    const options = [{ value: "all", label: "All Phases" }];
    const hasInfinity = phases.some((p) => p <= 3);
    const hasMultiverse = phases.some((p) => p >= 4);
    if (hasInfinity && hasMultiverse) {
      options.push({ value: "infinity", label: "Infinity Saga (1–3)" });
      options.push({ value: "multiverse", label: "Multiverse Saga (4–6)" });
    }
    for (const p of phases) {
      options.push({ value: String(p), label: `Phase ${p}` });
    }
    phaseSelect.replaceChildren(
      ...options.map(({ value, label }) => {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = label;
        return opt;
      })
    );
    phaseSelect.hidden = false;
    phaseSelect.addEventListener("change", () => {
      phaseFilter = phaseSelect.value;
      draw();
    });
  }

  const minSelect = document.getElementById("min-appearances");
  if (minSelect) {
    minSelect.addEventListener("change", () => {
      minAppearances = Number(minSelect.value) || 2;
      draw();
    });
  }

  const searchInput = document.getElementById("character-search");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      if (!lastLayout) return;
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

  const resetBtn = document.getElementById("reset-highlight");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      const needsRedraw = phaseFilter !== "all" || minAppearances !== 2;
      phaseFilter = "all";
      minAppearances = 2;
      if (phaseSelect) phaseSelect.value = "all";
      if (minSelect) minSelect.value = "2";
      if (needsRedraw) {
        draw();
      }
      clearHighlight();
    });
  }

  draw();
}
