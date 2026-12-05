# Marvel Cinematic Universe Character Timeline

Interactive narrative-chart visualizations showing how characters cross between films and TV series in the Marvel Cinematic Universe (MCU).

by Andrew Brampton ([bramp.net](https://bramp.net)) (c) 2018-2026

[!["Buy Me A Coffee"](https://www.buymeacoffee.com/assets/img/custom_images/orange_img.png)](https://www.buymeacoffee.com/bramp)

[![Test](https://github.com/bramp/mcu/actions/workflows/test.yml/badge.svg)](https://github.com/bramp/mcu/actions/workflows/test.yml)
[![Deploy to GitHub Pages](https://github.com/bramp/mcu/actions/workflows/deploy.yml/badge.svg)](https://github.com/bramp/mcu/actions/workflows/deploy.yml)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

[Live Site](https://bramp.github.io/mcu/) · [Blog Post](https://blog.bramp.net/post/2018/04/08/the-mcu/)

---

## Charts

- **Home**: [index.html](https://bramp.github.io/mcu/)
- **Films (Phases 1–6)**: [film.html](https://bramp.github.io/mcu/film.html)
- **Combined (Films + Disney+)**: [all.html](https://bramp.github.io/mcu/all.html)
- **Disney+ Series & Specials**: [disney.html](https://bramp.github.io/mcu/disney.html)
- **ABC Television**: [abc.html](https://bramp.github.io/mcu/abc.html)
- **Netflix Television**: [netflix.html](https://bramp.github.io/mcu/netflix.html)

## Development

### Prerequisites

- Python 3.12+ with [`uv`](https://docs.astral.sh/uv/)
- Node.js 20+ with `npm`

### Commands

```bash
make install       # Install locked Python and Node dependencies
make all           # Run format checks, linters, type checks, and tests
make test          # Run Python (pytest) and JS (vitest) test suites
make format        # Format Python and JS/HTML/CSS files
make fix           # Auto-fix lint and formatting issues
make data          # Re-fetch and regenerate dataset JSON files
make server        # Serve static site locally on http://localhost:8000
```

## License

Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) for details.
