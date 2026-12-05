# MCU Character Timeline Makefile

.PHONY: all install format format-check analyze test test-ci test-ci-py test-ci-js fix upgrade check-upgrade clean data server

all: format-check analyze test

install:
	uv sync --locked
	npm ci

format:
	uv run ruff format .
	npx prettier --write .

format-check:
	uv run ruff format --check .
	npx prettier --check .

analyze:
	uv run ruff check .
	uv run mypy fetch.py tests
	npm run lint

test:
	uv run pytest
	npm test

test-ci: test-ci-py test-ci-js

test-ci-py:
	uv run ruff format --check .
	uv run ruff check .
	uv run mypy fetch.py tests
	uv run pytest -v

test-ci-js:
	npx prettier --check .
	npm run lint
	npm test
	npm run build

fix:
	uv run ruff check --fix .
	uv run ruff format .
	npx eslint --fix .
	npx prettier --write .

upgrade:
	uv lock --upgrade && uv sync
	npm update

check-upgrade:
	npm outdated || true

clean:
	rm -rf dist .pytest_cache .mypy_cache .ruff_cache coverage

# Data pipeline targets
cache:
	mkdir -p cache

data: film.json disney.json all.json netflix.json abc.json

film.json: fetch.py film.csv cache
	uv run python fetch.py film.csv > film.json

disney.json: fetch.py disney.csv cache
	uv run python fetch.py disney.csv > disney.json

all.json: fetch.py film.csv disney.csv cache
	uv run python fetch.py film.csv disney.csv > all.json

netflix.json: fetch.py netflix.csv cache
	uv run python fetch.py netflix.csv > netflix.json

abc.json: fetch.py abc.csv cache
	uv run python fetch.py abc.csv > abc.json

server:
	npm run build
	uv run python -m http.server 8000 -d dist
