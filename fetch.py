#!/usr/bin/env python3
#
# TODO: Fix parsing of characters with multiple names (e.g. War Machine is listed as
# "James Rhodes" in Iron Man 1, but "James Rhodes / War Machine" in Iron Man 2).
#
import csv
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from collections.abc import Callable
from typing import IO, Any

from sortedcontainers import SortedSet

WIKI = "http://marvel-movies.wikia.com/api.php?"

# Fields in the CSV
NAME_FIELD = "Name"

# Rename characters (to a cannonical name)
CHARACTER_RENAMES = {
    "Thor Odinson": "Thor",
    "Loki Laufeyson": "Loki",
    "James Rhodes": "War Machine",
    "Iron Patriot": "War Machine",
    "Dr. Strange": "Doctor Strange",
    "Tony Stark": "Iron Man",
    "Clint Barton": "Hawkeye",
    "Drax the Destroyer": "Drax",
    "The Hulk": "Hulk",
    "Bucky Barnes": "Winter Soldier",
    "White Wolf": "Winter Soldier",
    "Professor Erik Selvig": "Erik Selvig",
    "Wanda Maximoff": "Scarlet Witch",
    "Pietro Maximoff": "Quicksilver",
    'Thaddeus "Thunderbolt" Ross': "Thaddeus Ross",
    "Hope van Dyne": "Wasp",
    # Shield
    "Quake": "Daisy Johnson",
    "Alphonso Mackenzie": 'Alphonso "Mack" Mackenzie',
    "Slingshot": "Yo-Yo",  # Elena "Yo-Yo" Rodriguez/Slingshot
    # Netflix
    'Franklin "Foggy" Nelson': "Foggy Nelson",
}

MAINSERIES_RENAME = {
    "Stan Lee": "Avengers",
    "F.R.I.D.A.Y.": "Iron Man",
    "Doctor Strange": "Doctor Strange",
    "Black Panther": "Black Panther",
    "Ayo": "Black Panther",
    "T'Chaka": "Black Panther",
    "Vision": "Avengers",
    "Scarlet Witch": "Avengers",
    "Quicksilver": "Avengers",
    "Ant-Man": "Ant-Man",
    "Hulk": "Hulk",
    "The Collector": "Guardians of the Galaxy",
    "Carina": "Guardians of the Galaxy",
    "Captain America": "Captain America",
    "Iron Man": "Iron Man",
    "Mantis": "Guardians of the Galaxy",
    "Spider-Man": "Spider-Man",
    "Shuri": "Black Panther",
    "Thor": "Thor",
}

# Extra info to add to the films
EXTRA = {
    # Netflex
    "Daredevil (Season 1)": {"released": "2015-04-10"},
    "Jessica Jones (Season 1)": {"released": "2015-11-20"},
    "Daredevil (Season 2)": {"released": "2016-03-18"},
    "Luke Cage (Season 1)": {"released": "2016-09-30"},
    "Iron Fist (Season 1)": {"released": "2017-03-17"},
    "The Defenders (Season 1)": {"released": "2017-08-18"},
    "The Punisher (Season 1)": {"released": "2017-11-17"},
    "Jessica Jones (Season 2)": {"released": "2018-03-08"},
    "Luke Cage (Season 2)": {"released": "2018-06-22"},
    "Iron Fist (Season 2)": {"released": "2018-09-07"},
    "Daredevil (Season 3)": {"released": "2018-10-19"},
    "Jessica Jones (Season 3)": {"released": "2018-99-04"},  # unknown released date
    "The Punisher (Season 2)": {"released": "2019-99-03"},  # unknown released date
    # ABC
    "Agents of S.H.I.E.L.D. (Season 1)": {"released": "2013-09-24"},
    "Agents of S.H.I.E.L.D. (Season 2)": {"released": "2014-09-23"},
    "Agent Carter (Season 1)": {"released": "2015-01-06"},
    "Agents of S.H.I.E.L.D. (Season 3)": {"released": "2015-09-29"},
    "Agent Carter (Season 2)": {"released": "2016-01-19"},
    "Agents of S.H.I.E.L.D. (Season 4)": {"released": "2016-09-20"},
    "Inhumans (Season 1)": {"released": "2017-09-29"},
    "Agents of S.H.I.E.L.D. (Season 5)": {"released": "2017-12-01"},
}


def eprint(*args: Any, **kwargs: Any) -> None:
    print(*args, file=sys.stderr, **kwargs)


def fetch(name: str, url: str) -> IO[str]:
    filename = "cache/" + name
    try:
        return open(filename)
    except FileNotFoundError:
        with urllib.request.urlopen(url) as r:
            with open(filename, "w") as f:
                f.write(r.read().decode("utf-8"))
            time.sleep(1)
    return open(filename)


def fetch_wiki_json(title: str) -> IO[str]:
    request = {
        "action": "query",
        "prop": "revisions",
        "rvprop": "content",
        "format": "json",
        "formatversion": "2",
        "titles": title,
    }
    params = urllib.parse.urlencode(request)
    return fetch(title, WIKI + params)


def parse_wiki_json(r: IO[str], parser: Callable[[dict[str, Any]], None]) -> None:
    data = json.loads(r.read())
    pages = data["query"]["pages"]
    for _id, page in pages.items():
        parser(page)


def between(content: str, start: str, end: str) -> str | None:
    """Return the content between two regex matches"""
    start_re = re.compile(start)
    s = start_re.search(content)
    if s is None:
        return None

    end_re = re.compile(end)
    e = end_re.search(content, s.end(0))
    if e is None:
        return None

    return content[s.end(0) : e.start(0)]


def parse_wiki_link(s: str) -> str:
    try:
        # find the last link in s with the greedy '.*'
        link = between(s, r".*\[\[", r"\]\]")
        if link is None:
            return s

        if "|" in link:
            # It would make more sense to use the canonical link; however, using the display name
            # leads to better results. For example, Tony Stark has 2 links, "Iron Man (Armor)" and
            # "Anthony Stark", but in both cases a display name of "Tony Stark".
            link, display = link.split("|", 1)
            i = display.rfind("/")
            if i == -1:
                return display

            return display[i + 1 : len(display)]

        return link

    except ValueError:
        return s


def is_tba(character: str) -> bool:
    """Is this not really a character, just a slot for a 'to be announced'"""
    return character.lower() in (
        "tba",
        "a to-be-confirmed character",
        "to-be-confirmed character",
        "a to-be-revealed character",
        "''to be added''",
    )


def is_heading(character: str) -> bool:
    """Is this a heading"""
    return character.startswith("=")


def parse_cast(cast: str) -> list[tuple[str, str]]:
    actors: list[tuple[str, str]] = []
    for line in cast.splitlines():
        line = line.lstrip("*")
        if line == "":
            continue

        m = re.match(r"(.+)\s+as\s+(.+)", line)
        if m:
            actor = m.group(1)
            character = m.group(2)
        else:
            actor = character = line

        actor = parse_wiki_link(actor)
        character = parse_wiki_link(character)

        # Filter out matches we don't know
        if is_tba(character):
            continue

        if is_heading(character):
            continue

        if character.lower().startswith(("himself", "herself")):
            character = actor

        actors.append((character, actor))
    return actors


def parse_tv(page: dict[str, Any]) -> None:
    title = page["title"]
    content = page["revisions"][0]["*"]

    # Find the cast section ==Cast==
    cast = between(content, r"==\s*Cast\s*==\n", r"\n==[^=]")
    if cast is None:
        raise Exception("failed to find cast in " + title)

    season = 1
    while True:
        season_cast = between(cast, rf"===\s*Season {season}\s*===\n", r"\n(===[^=]|$)")
        if season_cast is None:
            # The very first season isn't found, so assume a single season TV show
            if season == 1:
                for character, actor in parse_cast(cast):
                    character, actor = fix_character(character, actor)
                    characters[character].add((title, season))

            break

        for character, actor in parse_cast(season_cast):
            character, actor = fix_character(character, actor)
            characters[character].add((title, season))

        season += 1


def fix_character(character: str, actor: str) -> tuple[str, str]:
    if actor == "Stan Lee":
        character = "Stan Lee"

    if character in CHARACTER_RENAMES:
        character = CHARACTER_RENAMES[character]

    return character, actor


def parse_film(page: dict[str, Any]) -> None:
    title = page["title"]
    content = page["revisions"][0]["*"]
    cast = between(content, r"==\s*Cast\s*==\n", r"==")
    if cast is None:
        raise Exception("failed to find cast in " + title)

    for character, actor in parse_cast(cast):
        character, actor = fix_character(character, actor)
        characters[character].add((title, None))


def tryInt(s: str) -> bool:
    try:
        int(s)
        return True
    except ValueError:
        return False


def get(d: dict[str, Any], keys: list[str]) -> Any:
    for k in keys:
        if k in d:
            return d[k]
    return None


def set_default(obj: Any) -> Any:
    if isinstance(obj, SortedSet):
        return list(obj)
    raise TypeError


def filmTitle(film: str) -> str:
    film = film.replace(" (film)", "")
    film = film.replace(" (Netflix series)", "")
    film = film.replace(" (TV series)", "")
    return film


def filmSeasonTitle(film: str, season: int | None) -> str:
    film = filmTitle(film)
    if season:
        return f"{film} (Season {season})"
    return film


def output_json(
    corpus: str,
    films_index: list[dict[str, str]],
    characters: defaultdict[str, Any],
) -> None:
    json_films_by_title: dict[str, dict[str, Any]] = {}

    for _character, films in characters.items():
        for wiki_title, season in films:
            title = filmTitle(wiki_title)
            long_title = filmSeasonTitle(wiki_title, season)
            if long_title in json_films_by_title:
                continue

            json_film: dict[str, Any] = {
                "name": long_title,
                "wiki": wiki_title,
                "characters": [],
            }

            if season:
                json_film["series"] = title
                json_film["season"] = season

            # Find the movie in the film_index
            f = next(f for f in films_index if f[NAME_FIELD] == wiki_title)
            if not f:
                raise Exception("failed to find film " + wiki_title)

            # Adds additional information, such as order, series, etc
            for key, value in f.items():
                key = key.lower()
                if key not in json_film:
                    if tryInt(value):
                        json_film[key] = int(value)
                    else:
                        json_film[key] = value

            if long_title in EXTRA:
                json_film.update(EXTRA[long_title])

            json_films_by_title[long_title] = json_film

    json_characters: list[dict[str, Any]] = []
    for character, films in characters.items():
        series_counts: defaultdict[str, int] = defaultdict(int)

        # Which series is this character in
        for name, season in films:
            title = filmSeasonTitle(name, season)
            series_counts[json_films_by_title[title]["series"]] += 1

        series = sorted(series_counts.items(), key=lambda x: (x[1], x[0]), reverse=True)
        mainseries = series[0][0]

        if corpus == "film":  # TODO Change to 'if has series'
            # Skip characters who don't cross series
            # TODO Filter this client side
            if len(series) <= 1:
                eprint(f"discarding {character} from {films}")
                continue

            # If Avengers is #1 make sure there isn't a more specific movie with an equal score
            if mainseries == "Avengers" and len(series) > 1 and series[0][1] == series[1][1]:
                mainseries = series[1][0]

            # There are characters who appeared in more other films, than their own!
            if character in MAINSERIES_RENAME:
                mainseries = MAINSERIES_RENAME[character]

        else:
            # Skip characters who aren't in more than one season
            if len(films) <= 1:
                eprint(f"discarding {character} from {films}")
                continue

            # If The Defenders is #1 make sure there isn't a more specific show with an equal score
            if mainseries == "The Defenders" and len(series) > 1 and series[0][1] == series[1][1]:
                mainseries = series[1][0]

        json_characters.append(
            {
                "name": character,
                "films": len(films),  # Number of films, or number of TV seasons.
                "series": len(series),  # Number of film series or TV series.
                "mainseries": mainseries,  # The main series they are associated with.
            }
        )
        for film, season in films:
            title = filmSeasonTitle(film, season)
            json_films_by_title[title]["characters"].append(character)

    # TODO Sort this data, so its easier to diff changes in the output.
    json_characters = sorted(json_characters, key=lambda character: character["name"])
    json_films = sorted(
        json_films_by_title.values(), key=lambda film: get(film, ["released", "name"])
    )

    data = {
        "characters": json_characters,
        "films": json_films,
    }

    print(json.dumps(data, default=set_default, indent="\t"))


characters: defaultdict[str, Any] = defaultdict(SortedSet)  # Global var


def main() -> None:
    if len(sys.argv) < 2:
        print(f"{sys.argv[0]} <csv file>")
        sys.exit(0)

    filename = sys.argv[1]
    films: list[dict[str, str]] = []
    with open(filename) as f:
        for row in csv.DictReader(f):
            films.append(row)

    corpus = os.path.splitext(filename)[0]
    if corpus == "film":
        parser = parse_film
    elif corpus in ("abc", "netflix"):
        parser = parse_tv
    else:
        raise Exception(f"Invalid corpus {corpus}")

    for film in films:
        with fetch_wiki_json(film[NAME_FIELD]) as page:
            parse_wiki_json(page, parser)

    if corpus == "film":
        characters["Doctor Strange"].add(("Doctor Strange (film)", None))  # TODO Fix this

        # Ensure Stan Lee is in all the movies
        for film in films:
            characters["Stan Lee"].add((film["Name"], None))

    output_json(corpus, films, characters)


if __name__ == "__main__":
    main()
