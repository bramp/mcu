// Marvel Cinematic Universe Timeline
// By Andrew Brampton (bramp.net)

import { narrative as narrativeLayout } from "./narrative.js";

const movieWidth = 15; // Horizontal width of movies
const labelSize = [100, 15];
const textHeight = 15;
const scenePadding = [5, movieWidth / 2, textHeight, movieWidth / 2];

const DISNEY_SERIES = new Set([
  "WandaVision",
  "The Falcon and the Winter Soldier",
  "Loki",
  "Hawkeye",
  "Moon Knight",
  "Ms. Marvel",
  "She-Hulk",
  "Werewolf by Night",
  "Secret Invasion",
  "Echo",
  "Agatha All Along",
  "Daredevil",
  "Ironheart",
  "Wonder Man",
  "The Punisher",
  "VisionQuest",
]);

export function cssName(name) {
  return name.toLowerCase().replace(/\s+/g, "-").replace(/\./g, "");
}

export function isTvEntry(film) {
  return Boolean(
    film.season ||
    (film.wiki &&
      (film.wiki.includes("series)") ||
        film.wiki.includes("Special)") ||
        film.wiki.includes("Holiday Special"))) ||
    DISNEY_SERIES.has(film.series)
  );
}

export function initTheme() {
  const saved = (() => {
    try {
      return localStorage.getItem("mcu-theme");
    } catch {
      return null;
    }
  })();
  const initial = saved === "light" || saved === "dark" ? saved : "dark";
  applyTheme(initial);

  const btn = document.getElementById("theme-toggle");
  if (btn) {
    btn.addEventListener("click", () => {
      const current = document.documentElement.dataset.theme || "dark";
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        localStorage.setItem("mcu-theme", next);
      } catch {
        // Ignore storage restrictions.
      }
    });
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = document.getElementById("theme-toggle");
  if (btn) {
    btn.textContent = theme === "dark" ? "☀" : "☾";
    btn.title =
      theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
    btn.setAttribute("aria-label", btn.title);
  }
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

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext ? canvas.getContext("2d") : null;
  if (ctx) {
    ctx.font = "12px system-ui, -apple-system, Helvetica, Arial, sans-serif";
    for (const character of unmeasured) {
      character.width = Math.ceil(ctx.measureText(character.name).width) + 12;
    }
    return;
  }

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
    character.width = node.getComputedTextLength() + 12;
  }
  svg.selectAll("text.temp").remove();
}

function outlineText(parent) {
  const g = parent.append("g");
  g.append("text").attr("class", "outline");
  g.append("text");
  return g;
}

function wikiUrl(wikiTitle) {
  return `https://marvel-movies.fandom.com/wiki/${encodeURIComponent(
    wikiTitle.replace(/ /g, "_")
  )}`;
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
  initTheme();

  const dataPromise = fetch(file, {
    mode: "cors",
    credentials: "same-origin",
  }).then((res) => {
    if (!res.ok) {
      throw new Error(`Failed to load ${file}: ${res.status}`);
    }
    return res.json();
  });

  const containerEl = document.getElementById("chart-container");
  const container = containerEl ? d3.select(containerEl) : d3.select("body");

  const svg = container
    .append("svg")
    .attr("xmlns", "http://www.w3.org/2000/svg")
    .attr("id", "narrative-chart");

  const phaseLayer = svg.append("g").attr("class", "phase-bands");
  const bodyLayer = svg.append("g").attr("class", "chart-body");
  const tooltip = createTooltip();
  enableDragPan(containerEl, tooltip);

  // Floating selection card (bottom-right)
  const selectionCard = document.createElement("aside");
  selectionCard.id = "selection-card";
  selectionCard.className = "selection-card";
  selectionCard.setAttribute("aria-live", "polite");
  selectionCard.hidden = true;
  document.body.appendChild(selectionCard);

  // Bottom overview minimap scrubber
  const minimapDock = document.createElement("div");
  minimapDock.id = "minimap-dock";
  minimapDock.className = "minimap-dock";
  minimapDock.hidden = true;
  document.body.appendChild(minimapDock);
  const minimapSvg = d3.select(minimapDock).append("svg");
  const minimapScenesLayer = minimapSvg.append("g");
  const minimapLinksLayer = minimapSvg.append("g");
  const minimapViewport = minimapSvg
    .append("rect")
    .attr("class", "minimap-viewport")
    .attr("rx", 3)
    .attr("ry", 3);

  const rawData = await dataPromise;
  const isMixedCorpus =
    rawData.films.some((f) => !isTvEntry(f)) &&
    rawData.films.some((f) => isTvEntry(f));

  let films = [];
  let lastLayout = null;
  let phaseFilter = "all";
  let minAppearances = 2;
  let zoom = 1;
  let baseWidth = 1000;
  let baseHeight = 800;
  let currentTopOffset = 0;
  let activeSelection = null;

  function applyZoom(newZoom) {
    zoom = Math.max(0.25, Math.min(2.0, Number(newZoom.toFixed(2))));
    svg
      .attr("width", Math.round(baseWidth * zoom))
      .attr("height", Math.round(baseHeight * zoom));
    const zoomLabel = document.getElementById("zoom-reset");
    if (zoomLabel) {
      zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    }
    updateMinimapViewport();
  }

  function scrollToPoint(x, y) {
    if (!containerEl) return;
    containerEl.scrollTo({
      left: Math.max(0, x * zoom - containerEl.clientWidth * 0.35),
      top: Math.max(
        0,
        (y + currentTopOffset) * zoom - containerEl.clientHeight * 0.35
      ),
      behavior: "smooth",
    });
  }

  function renderSelectionCard() {
    if (!activeSelection) {
      selectionCard.hidden = true;
      return;
    }

    selectionCard.replaceChildren();

    const header = document.createElement("div");
    header.className = "selection-card-header";
    const titleEl = document.createElement("h2");
    titleEl.className = "selection-card-title";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "selection-card-close";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", "Close details");
    closeBtn.addEventListener("click", () => clearHighlight());
    header.append(titleEl, closeBtn);
    selectionCard.appendChild(header);

    const meta = document.createElement("div");
    meta.className = "selection-card-meta";
    const chips = document.createElement("div");
    chips.className = "selection-card-chips";
    const footer = document.createElement("div");
    footer.className = "selection-card-footer";

    if (activeSelection.type === "character") {
      const ch = activeSelection.item;
      titleEl.textContent = ch.name;

      const badge = document.createElement("span");
      badge.className = `series-badge s-${cssName(ch.mainseries)}`;
      badge.textContent = ch.mainseries;
      meta.appendChild(badge);

      const scenes = ch.appearances.map((a) => a.scene);
      const years = scenes
        .map((s) => (s.released ? s.released.slice(0, 4) : null))
        .filter(Boolean);
      const span =
        years.length >= 2 && years[0] !== years[years.length - 1]
          ? ` · ${years[0]}–${years[years.length - 1]}`
          : years.length === 1
            ? ` · ${years[0]}`
            : "";
      const summary = document.createElement("span");
      summary.textContent = `${scenes.length} appearance${scenes.length === 1 ? "" : "s"}${span}`;
      meta.appendChild(summary);

      for (const scene of scenes) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "selection-chip";
        chip.textContent = scene.name;
        chip.addEventListener("click", () => {
          scrollToPoint(scene.x, scene.y + scene.height / 2);
        });
        chips.appendChild(chip);
      }

      const link = document.createElement("a");
      link.href = wikiUrl(ch.name);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "View on Marvel Movies Wiki ↗";
      footer.appendChild(link);
    } else {
      const film = activeSelection.item;
      titleEl.textContent = film.name;

      const badge = document.createElement("span");
      badge.className = `series-badge s-${cssName(film.series)}`;
      badge.textContent = film.series;
      meta.appendChild(badge);

      const infoParts = [];
      if (film.phase) infoParts.push(`Phase ${film.phase}`);
      if (film.released) infoParts.push(film.released);
      infoParts.push(`${film.appearances.length} characters`);
      const summary = document.createElement("span");
      summary.textContent = infoParts.join(" · ");
      meta.appendChild(summary);

      for (const app of film.appearances) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "selection-chip";
        chip.textContent = app.character.name;
        chip.addEventListener("click", () => {
          highlightCharacter(app.character);
        });
        chips.appendChild(chip);
      }

      if (film.wiki) {
        const link = document.createElement("a");
        link.href = wikiUrl(film.wiki);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "View on Marvel Movies Wiki ↗";
        footer.appendChild(link);
      }
    }

    selectionCard.append(meta, chips);
    if (footer.childNodes.length > 0) {
      selectionCard.appendChild(footer);
    }
    selectionCard.hidden = false;
  }

  function dimAll(value) {
    films.forEach((film) => {
      film._dim = value;
      film._active = false;
      film.characters.forEach((character) => {
        character._dim = value;
        character._active = false;
      });
    });
  }

  function highlightCharacter(character) {
    dimAll(true);
    character._dim = false;
    character._active = true;
    character.appearances.forEach((appearance) => {
      appearance.scene._dim = false;
    });
    activeSelection = { type: "character", item: character };
    updateStyles();
    renderSelectionCard();
  }

  function highlightFilm(film) {
    dimAll(true);
    film._dim = false;
    film._active = true;
    film.characters.forEach((character) => {
      character._dim = false;
      character._active = true;
    });
    activeSelection = { type: "film", item: film };
    updateStyles();
    renderSelectionCard();
  }

  function clearHighlight() {
    dimAll(false);
    activeSelection = null;
    updateStyles();
    renderSelectionCard();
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
    const links = bodyLayer
      .selectAll("path.link")
      .classed("dim", (d) => Boolean(d.character._dim))
      .classed("active", (d) => Boolean(d.character._active));

    // Raise active paths so glowing trajectories render cleanly on top.
    links.filter((d) => Boolean(d.character._active)).raise();

    bodyLayer
      .selectAll("g.intro")
      .classed("dim", (intro) => Boolean(intro.character._dim))
      .classed("active", (intro) => Boolean(intro.character._active));

    bodyLayer
      .selectAll("g.movie")
      .classed("active", (film) => Boolean(film._active))
      .selectAll("rect")
      .classed("dim", (film) => Boolean(film._dim));

    bodyLayer
      .selectAll("g.movie")
      .selectAll("text")
      .classed("dim", (film) => Boolean(film._dim));

    bodyLayer
      .selectAll("g.movie")
      .selectAll("circle.dot")
      .classed("dim", (a) => Boolean(a.character._dim))
      .classed("active", (a) => Boolean(a.character._active));

    // Sync minimap highlight
    const miniLinks = minimapLinksLayer
      .selectAll("path.minimap-link")
      .classed("dim", (d) => Boolean(d.character._dim))
      .classed("active", (d) => Boolean(d.character._active));
    miniLinks.filter((d) => Boolean(d.character._active)).raise();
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
    if (isMixedCorpus) parts.push(isTvEntry(film) ? "Disney+" : "Film");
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

    const totalH = Math.ceil(extentH + topOffset + 60);
    const totalW = Math.ceil(extentW + 80);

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
        .attr("y", 18)
        .attr("text-anchor", "middle")
        .text(`Phase ${band.phase}`);
    });

    // Subtle release-year ruler right beneath phase labels.
    let lastYear = null;
    let lastYearX = -Infinity;
    for (const scene of scenes) {
      if (!scene.released) continue;
      const year = scene.released.slice(0, 4);
      const cx = scene.x + scene.width / 2;
      if (year !== lastYear && cx - lastYearX >= 48) {
        phaseLayer
          .append("text")
          .attr("class", "year-label")
          .attr("x", cx)
          .attr("y", 35)
          .attr("text-anchor", "middle")
          .text(year);
        lastYear = year;
        lastYearX = cx;
      }
    }
  }

  function updateMinimapViewport() {
    if (!containerEl || minimapDock.hidden || baseWidth <= 0) return;
    const viewX = containerEl.scrollLeft / zoom;
    const viewY = containerEl.scrollTop / zoom;
    const viewW = Math.min(baseWidth, containerEl.clientWidth / zoom);
    const viewH = Math.min(baseHeight, containerEl.clientHeight / zoom);
    minimapViewport
      .attr("x", Math.max(0, Math.min(baseWidth - viewW, viewX)))
      .attr("y", Math.max(0, Math.min(baseHeight - viewH, viewY)))
      .attr("width", Math.max(40, viewW))
      .attr("height", Math.max(40, viewH));
  }

  function drawMinimap(layout, topOffset) {
    if (!containerEl || !layout) {
      minimapDock.hidden = true;
      return;
    }
    minimapDock.hidden = false;
    minimapSvg
      .attr("viewBox", `0 0 ${baseWidth} ${baseHeight}`)
      .attr("preserveAspectRatio", "none");

    minimapScenesLayer
      .selectAll("line.minimap-scene")
      .data(layout.scenes())
      .join("line")
      .attr("class", "minimap-scene")
      .attr("x1", (s) => s.x + s.width / 2)
      .attr("x2", (s) => s.x + s.width / 2)
      .attr("y1", (s) => s.y + topOffset)
      .attr("y2", (s) => s.y + s.height + topOffset);

    minimapLinksLayer
      .attr("transform", `translate(0,${topOffset})`)
      .selectAll("path.minimap-link")
      .data(layout.links())
      .join("path")
      .attr("class", (d) => `minimap-link s-${cssName(d.character.mainseries)}`)
      .attr("d", layout.link());

    updateMinimapViewport();
  }

  // Minimap scrub interaction
  let scrubbing = false;
  function scrubMinimap(event) {
    if (!containerEl) return;
    const rect = minimapSvg.node().getBoundingClientRect();
    const ratioX = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / rect.width)
    );
    const ratioY = Math.max(
      0,
      Math.min(1, (event.clientY - rect.top) / rect.height)
    );
    const targetX = ratioX * baseWidth * zoom - containerEl.clientWidth / 2;
    const targetY = ratioY * baseHeight * zoom - containerEl.clientHeight / 2;
    containerEl.scrollLeft = Math.max(0, targetX);
    containerEl.scrollTop = Math.max(0, targetY);
  }

  minimapDock.addEventListener("pointerdown", (event) => {
    scrubbing = true;
    minimapDock.setPointerCapture(event.pointerId);
    scrubMinimap(event);
  });
  minimapDock.addEventListener("pointermove", (event) => {
    if (scrubbing) scrubMinimap(event);
  });
  minimapDock.addEventListener("pointerup", () => {
    scrubbing = false;
  });
  minimapDock.addEventListener("pointercancel", () => {
    scrubbing = false;
  });

  if (containerEl) {
    containerEl.addEventListener("scroll", updateMinimapViewport, {
      passive: true,
    });
    window.addEventListener("resize", updateMinimapViewport);

    // Ctrl/Cmd + wheel zoom
    containerEl.addEventListener(
      "wheel",
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const factor = event.deltaY < 0 ? 1.12 : 0.89;
        applyZoom(zoom * factor);
      },
      { passive: false }
    );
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
    activeSelection = null;
    renderSelectionCard();

    bodyLayer.selectAll("*").remove();
    phaseLayer.selectAll("*").remove();

    if (films.length === 0) {
      lastLayout = null;
      minimapDock.hidden = true;
      baseWidth = 500;
      baseHeight = 120;
      svg.attr("viewBox", `0 0 ${baseWidth} ${baseHeight}`);
      applyZoom(1);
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
    const hasYears = scenes.some((s) => Boolean(s.released));
    currentTopOffset = hasPhases ? 46 : hasYears ? 24 : 0;

    const [extentW, extentH] = layout.extent();
    baseWidth = Math.ceil(extentW + 80);
    baseHeight = Math.ceil(extentH + currentTopOffset + 60);

    svg.attr("viewBox", `0 0 ${baseWidth} ${baseHeight}`);
    applyZoom(zoom);

    bodyLayer.attr("transform", `translate(0,${currentTopOffset})`);

    drawPhaseBands(scenes, extentW, extentH, currentTopOffset);
    drawLinks(bodyLayer, layout);
    drawIntros(bodyLayer, layout);
    drawMovies(bodyLayer, layout);
    drawAppearances(bodyLayer);
    drawCopyright(bodyLayer, layout);
    drawMinimap(layout, currentTopOffset);
    refreshCharacterDatalist();
  }

  function drawLinks(root, layout) {
    const linksGroup = root.append("g").attr("class", "links-layer");
    linksGroup
      .selectAll("path.link")
      .data(layout.links())
      .join("path")
      .attr("class", (d) => `link s-${cssName(d.character.mainseries)}`)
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
  }

  function drawIntros(root, layout) {
    const introsGroup = root.append("g").attr("class", "intros-layer");
    const intros = introsGroup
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
          .attr("y", -5)
          .attr("x", -4)
          .attr("width", 3)
          .attr("height", 10)
          .attr("rx", 1.5);

        outlineText(g)
          .selectAll("text")
          .attr("text-anchor", "end")
          .attr("y", "4px")
          .attr("x", "-9px");

        return g;
      });

    intros
      .attr(
        "class",
        (intro) => `intro s-${cssName(intro.character.mainseries)}`
      )
      .attr(
        "transform",
        (intro) => `translate(${Math.round(intro.x)},${Math.round(intro.y)})`
      )
      .selectAll("text")
      .text((intro) => intro.character.name);
  }

  function drawMovies(root, layout) {
    const moviesGroup = root.append("g").attr("class", "movies-layer");
    const verticalPadding = 6;

    const transform = (film) => {
      const x = Math.round(film.x) + 0.5;
      const y = Math.round(film.y) + 0.5;
      return `translate(${x},${y})`;
    };

    const movies = moviesGroup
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
          .attr("rx", movieWidth / 2)
          .attr("ry", movieWidth / 2);

        return g;
      });

    movies
      .attr(
        "class",
        (scene) =>
          `movie s-${cssName(scene.series)}${scene.phase ? ` p${scene.phase}` : ""}${
            isMixedCorpus && isTvEntry(scene) ? " is-tv" : ""
          }`
      )
      .attr("transform", transform);

    movies
      .selectAll("rect")
      .attr("width", movieWidth)
      .attr(
        "height",
        (film) =>
          film.height - film.padding[0] - film.padding[2] + 2 * verticalPadding
      );

    const text = movies.selectAll("text");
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
      .selectAll("circle.dot")
      .data((scene) => scene.appearances)
      .join("circle")
      .attr("r", 3.5)
      .attr("class", (a) => `dot s-${cssName(a.character.mainseries)}`)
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

  // Phase filter dropdown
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

  // Zoom controls
  const zoomOutBtn = document.getElementById("zoom-out");
  const zoomResetBtn = document.getElementById("zoom-reset");
  const zoomInBtn = document.getElementById("zoom-in");
  const zoomFitBtn = document.getElementById("zoom-fit");

  if (zoomOutBtn) {
    zoomOutBtn.addEventListener("click", () => applyZoom(zoom - 0.15));
  }
  if (zoomResetBtn) {
    zoomResetBtn.addEventListener("click", () => applyZoom(1));
  }
  if (zoomInBtn) {
    zoomInBtn.addEventListener("click", () => applyZoom(zoom + 0.15));
  }
  if (zoomFitBtn && containerEl) {
    zoomFitBtn.addEventListener("click", () => {
      const fitW = (containerEl.clientWidth - 24) / baseWidth;
      applyZoom(Math.min(1, fitW));
      containerEl.scrollTo({ left: 0, top: 0, behavior: "smooth" });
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
        if (match.introduction) {
          scrollToPoint(match.introduction.x, match.introduction.y);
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
      if (zoom !== 1) applyZoom(1);
      if (needsRedraw) {
        draw();
      }
      clearHighlight();
    });
  }

  draw();
}
