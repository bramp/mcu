# Changelog

All notable changes to this project are documented in this file.

## 2026-12-05

Major modernization after splitting `bramp/mcu` out of `bramp/projects` into its own repository.

### Added

- **Expanded MCU datasets through Phase 6 (December 2026)**:
  - `film.csv` / `film.json`: Expanded from 22 to 39 theatrical films (_Iron Man_ through _Spider-Man: Brand New Day_ and _Avengers: Doomsday_).
  - `disney.csv` / `disney.json`: Added 17 Marvel Studios live-action Disney+ series & Special Presentations (19 season/special entries through _VisionQuest_).
  - `all.json`: New combined Films + Disney+ dataset (58 entries, 161 cross-series characters).
  - Updated `abc.json` (_Agents of S.H.I.E.L.D._ Seasons 1–7) and `netflix.json` with real release dates.
- **New pages & interactive UX**:
  - Added `index.html` landing page, `all.html`, `disney.html`, shared sticky navigation bar, and `<datalist>` character search with smooth scroll-to-character.
  - Added Phase band shading, dashed dividers, `PHASE 1`–`PHASE 6` headers, and a 2008–2026 release-year ruler across phased charts.
  - Added interactive **Phase / Saga filter** (`Infinity Saga (1–3)`, `Multiverse Saga (4–6)`, or individual phases), **minimum-appearances filter** (`2+` to `8+`), **zoom controls** (`− / 100% / + / Fit` + `Ctrl/Cmd` wheel zoom), and a **Light / Dark theme toggle** (Cinema Dark default).
  - Added franchise-colored Bezier tracks with luminous active highlight glow, translucent glass pill capsules (dashed borders for Disney+ series on `all.html`), ringed station dots, a **bottom overview minimap scrubber**, a **floating selection card** with clickable jump-to-film / pivot-to-character chips & wiki links, hover tooltips, and click-and-drag panning.
- **Project infrastructure & CI/CD**:
  - Uniform `Makefile` covering Python (`uv`, `ruff`, `mypy --strict`, `pytest`) and JavaScript (`npm`, `eslint`, `prettier`, `vitest`).
  - SHA-pinned GitHub Actions (`test.yml`, keyless GitHub Pages `deploy.yml`, `dependabot-auto-merge.yml`), `.github/dependabot.yml` with cooldowns, `.pre-commit-config.yaml`, `README.md`, and `CHANGELOG.md`.
  - Unit test suites (`tests/test_fetch.py`, `tests/data.test.js`, `tests/narrative.test.js`) covering scraper parsing, dataset referential integrity, filtering, layout bounds, and zero label overlaps.
- **Google Tag Manager** (`GTM-KJXQ9QT5`) replacing defunct Universal Analytics (`UA-136478-8`).

### Changed

- **Data pipeline (`fetch.py`)**:
  - Migrated from `http://marvel-movies.wikia.com/api.php` to `https://marvel-movies.fandom.com/api.php` with MediaWiki `formatversion=2` support and zero external Python runtime dependencies (dropped `sortedcontainers`).
  - Added `(character, actor)` mantle-handoff and multiverse disambiguation (`Sam Wilson` vs `Captain America`, `Yelena Belova` vs `Black Widow`, `Shuri` vs `Black Panther`, `Doctor Doom` vs `Iron Man`, etc.) and fixed multi-role cast lines (`[[A]] and [[B]]`).
  - Capped the Stan Lee cameo rule to Infinity Saga films through _Avengers: Endgame_.
- **Frontend (`chart.js`, `narrative.js`, `common.css`)**:
  - Upgraded from D3 v3 + `es5-shim`/`es6-shim` to local bundled **D3 v7** (`7.9.2`) and native ES modules (`narrative.js` now has zero D3 dependency).
  - Deduplicated CSS into `common.css` with series colors for all 40 MCU franchises.
  - Added content-hash (`?v=<sha256>`) cache-busting in `scripts/build.mjs`, `<link rel="modulepreload">` / `<link rel="preload" as="fetch">` parallel loading, offscreen Canvas text measurement, and instant first paint.

### Fixed

- Optimized `narrative.js` vertical layout with obstacle-aware scene alignment and returning-character barycenter ordering (reducing `film.json` height from `1768px` to `971px`, `all.json` from `2458px` to `1215px`, and keeping all intro lines straight).
- Fixed `O(E²)` edge consolidation and `O(A²)` appearance filtering in `narrative.js` (~12× faster layout on `all.json`).
- Fixed floating-point infinite loop hang in `resolveCollisionsHorizontal()` on alphabetically sorted inputs, removed hardcoded `suggestedHeight = 1600` ceiling clamping that stacked _Fantastic 4_ labels, sorted intro collision checks left-to-right for zero overlaps, and fixed SVG hover z-order with `.raise()`.

## 2019-01-06

### Added

- Added _Captain Marvel_, _Avengers: Endgame_, _Agents of S.H.I.E.L.D._ Season 6, and _Jessica Jones_ Season 3.
- Added Karen Page to _The Punisher_ and Winter Soldier to _Avengers: Infinity War_.
- Added `Makefile` `deps` and `server` targets.

### Changed

- Updated Netflix show release dates and refreshed all MCU timeline datasets (`film.json`, `abc.json`, `netflix.json`).
- Allowed taller diagram layouts (`suggestedHeight = 1600`) and refined `narrative.js` collision handling.

### Fixed

- Fixed Wasp's canonical name (`Hope van Dyne` → `Wasp`), `Thaddeus "Thunderbolt" Ross` alias, and character-to-movie assignments (`Erik Selvig`, `Scarlet Witch`, `Quicksilver`, `The Collector`, `Carina`, `Bucky Barnes`, `Iron Patriot`).

## 2018-04-08

Initial public release featured in [The MCU Character Timeline blog post](https://blog.bramp.net/post/2018/04/08/the-mcu/).

### Added

- Python MediaWiki scraper (`fetch.py`) parsing MCU film, ABC (_Agents of S.H.I.E.L.D._, _Agent Carter_, _Inhumans_), and Netflix (_Daredevil_, _Jessica Jones_, _Luke Cage_, _Iron Fist_, _The Defenders_, _The Punisher_) cast lists into JSON sorted by release date.
- Interactive D3 v3 narrative timeline charts (`film.html`, `abc.html`, `netflix.html`, `chart.js`, `common.css`) powered by a customized `abcnews/d3-layout-narrative` (`narrative.js`) with title-height padding, click-to-highlight, and series colors.
- Initial repository scaffold (`2017-12-26`).
