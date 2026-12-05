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

WIKI = "https://marvel-movies.fandom.com/api.php?"
USER_AGENT = "bramp-mcu-timeline/1.0 (https://github.com/bramp/mcu)"

# Fields in the CSV
NAME_FIELD = "Name"

# Disambiguate mantle handoffs and multiverse variants by (character, actor)
ACTOR_CHARACTER_OVERRIDES: dict[tuple[str, str], str] = {
    # Mantle handoffs
    ("Captain America", "Anthony Mackie"): "Sam Wilson",
    ("Falcon", "Anthony Mackie"): "Sam Wilson",
    ("Falcon", "Danny Ramirez"): "Joaquín Torres",
    ("Black Widow", "Florence Pugh"): "Yelena Belova",
    ("Black Panther", "Letitia Wright"): "Shuri",
    ("Hawkeye", "Hailee Steinfeld"): "Kate Bishop",
    ("White Tiger", "Camila Rodriguez"): "Angela Del Toro",
    ("Muse", "Margarita Levieva"): "Heather Glenn",
    # Multiverse variants / distinct characters sharing a codename
    ("Captain Marvel", "Lashana Lynch"): "Maria Rambeau",
    ("Human Torch", "Chris Evans"): "Human Torch (Earth-121698)",
    ("Mr. Fantastic", "John Krasinski"): "Mr. Fantastic (Earth-838)",
    ("Blade", "Wesley Snipes"): "Blade (Earth-26320)",
    ("Elektra Natchios", "Jennifer Garner"): "Elektra (Earth-701306)",
    ("J.A.R.V.I.S.", "James D'Arcy"): "Edwin Jarvis",
}

# Generic background / unnamed extra labels that collide across unrelated movies
IGNORED_CHARACTERS = {
    "Actor",
    "Asgardian Kid",
    "Bonnie",
    "Charlie",
    "Donna",
    "John",
    "Masked God",
    "Nico",
    "Pete",
    "Security Guard",
    "Widow",
    "Zeus Pretty Boy",
    "Zeusette",
    "a member of the World Security Council",
}

# Rename characters (to a canonical name)
CHARACTER_RENAMES = {
    "Thor Odinson": "Thor",
    "Loki Laufeyson": "Loki",
    "Odin Borson": "Odin",
    "Lady Sif": "Sif",
    "James Rhodes": "War Machine",
    "Iron Patriot": "War Machine",
    "Dr. Strange": "Doctor Strange",
    "Tony Stark": "Iron Man",
    'Harold "Happy" Hogan': "Happy Hogan",
    "Steve Rogers": "Captain America",
    "Natalia Romanoff": "Black Widow",
    "Natasha Romanoff": "Black Widow",
    "Clint Barton": "Hawkeye",
    "Drax the Destroyer": "Drax",
    "The Hulk": "Hulk",
    "Bruce Banner": "Hulk",
    "the voice of The Hulk": "Hulk",
    "the voice of the Hulk": "Hulk",
    "Bucky Barnes": "Winter Soldier",
    "White Wolf": "Winter Soldier",
    "Professor Erik Selvig": "Erik Selvig",
    "Wanda Maximoff": "Scarlet Witch",
    "Pietro Maximoff": "Quicksilver",
    'Thaddeus "Thunderbolt" Ross': "Thaddeus Ross",
    "Hope van Dyne": "Wasp",
    "Stature": "Cassie Lang",
    "Rescue": "Pepper Potts",
    "Stonekeeper": "Red Skull",
    '"Scrapper 142"': "Valkyrie",
    "King Valkyrie": "Valkyrie",
    "T'Challa": "Black Panther",
    'Erik "Killmonger" Stevens': "Killmonger",
    "Mighty Thor": "Jane Foster",
    "Crossbones": "Brock Rumlow",
    "Agent 13": "Sharon Carter",
    "Power Broker": "Sharon Carter",
    'The "Mandarin"': "Trevor Slattery",
    "M.O.D.O.K.": "Yellowjacket",
    "The Leader": "Samuel Sterns",
    "Scorpion": "Mac Gargan",
    "Master Hamir": "Hamir",
    "President Matthew Ellis": "Matthew Ellis",
    "Ho Yinsen": "Yinsen",
    "Raza Hamidmi al-Wazar": "Raza",
    "Xu Shang-Chi": "Shang-Chi",
    "Shaun": "Shang-Chi",
    "Victor von Doom": "Doctor Doom",
    "Void": "Sentry",
    "US Agent": "U.S. Agent",
    "B-15": "Hunter B-15",
    "The Variant": "Sylvie",
    "Sylvie Laufeydottir": "Sylvie",
    "O.B.": "Ouroboros",
    "Swordsman": "Jack Duquesne",
    "Matt Murdock": "Daredevil",
    'Michelle "MJ" Jones': "MJ",
    "Michelle Jones": "MJ",
    "Michelle Jones-Watson": "MJ",
    "Mrs. Hart": "Sharon Davis",
    '"Herb Feltman"': "Herb",
    '"Phil Jones"': "Phil Jones",
    '"Dottie Jones"': "Dottie Jones",
    '"Norm Gentilucci"': "Norm",
    '"Pietro Maximoff"': "Ralph Bohner",
    "Dennis the Mailman": "Dennis Webber",
    "Teen": "Billy Maximoff",
    "William Kaplan": "Billy Maximoff",
    "Thomas Shepherd": "Tommy Maximoff",
    "Speed": "Tommy Maximoff",
    'Clark "Cherry" Pitts': "Cherry",
    # Shield
    "Skye": "Daisy Johnson",
    "Quake": "Daisy Johnson",
    "Alphonso Mackenzie": 'Alphonso "Mack" Mackenzie',
    "Slingshot": "Yo-Yo",  # Elena "Yo-Yo" Rodriguez/Slingshot
    # Netflix
    'Franklin "Foggy" Nelson': "Foggy Nelson",
    "Punisher": "The Punisher",
    "The Kingpin": "Kingpin",
}

MAINSERIES_RENAME = {
    "Stan Lee": "Avengers",
    "F.R.I.D.A.Y.": "Iron Man",
    "Doctor Strange": "Doctor Strange",
    "Wong": "Doctor Strange",
    "Black Panther": "Black Panther",
    "Ayo": "Black Panther",
    "T'Chaka": "Black Panther",
    "M'Baku": "Black Panther",
    "Okoye": "Black Panther",
    "Shuri": "Black Panther",
    "Vision": "Avengers",
    "Scarlet Witch": "Avengers",
    "Quicksilver": "Avengers",
    "Ant-Man": "Ant-Man",
    "Hulk": "Hulk",
    "Thaddeus Ross": "Hulk",
    "The Collector": "Guardians of the Galaxy",
    "Carina": "Guardians of the Galaxy",
    "Captain America": "Captain America",
    "Sam Wilson": "Captain America",
    "Winter Soldier": "Captain America",
    "Red Skull": "Captain America",
    "Iron Man": "Iron Man",
    "Mantis": "Guardians of the Galaxy",
    "Spider-Man": "Spider-Man",
    "Ned Leeds": "Spider-Man",
    "Thor": "Thor",
    "Valkyrie": "Thor",
    "Loki": "Thor",
    "Yelena Belova": "Black Widow",
    "Red Guardian": "Black Widow",
    "Captain Marvel": "Captain Marvel",
    "Ms. Marvel": "Captain Marvel",
    "Monica Rambeau": "Captain Marvel",
    "Shang-Chi": "Shang-Chi",
    "Daredevil": "Daredevil",
    "Kingpin": "Daredevil",
    "The Punisher": "Daredevil",
    "Doctor Doom": "Fantastic Four",
}

# Extra info to add to TV seasons / releases
EXTRA: dict[str, dict[str, Any]] = {
    # Netflix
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
    "The Punisher (Season 2)": {"released": "2019-01-18"},
    "Jessica Jones (Season 3)": {"released": "2019-06-14"},
    # ABC
    "Agents of S.H.I.E.L.D. (Season 1)": {"released": "2013-09-24"},
    "Agents of S.H.I.E.L.D. (Season 2)": {"released": "2014-09-23"},
    "Agent Carter (Season 1)": {"released": "2015-01-06"},
    "Agents of S.H.I.E.L.D. (Season 3)": {"released": "2015-09-29"},
    "Agent Carter (Season 2)": {"released": "2016-01-19"},
    "Agents of S.H.I.E.L.D. (Season 4)": {"released": "2016-09-20"},
    "Inhumans (Season 1)": {"released": "2017-09-29"},
    "Agents of S.H.I.E.L.D. (Season 5)": {"released": "2017-12-01"},
    "Agents of S.H.I.E.L.D. (Season 6)": {"released": "2019-05-10"},
    "Agents of S.H.I.E.L.D. (Season 7)": {"released": "2020-05-27"},
    # Disney+ multi-season overrides
    "Loki (Season 1)": {"released": "2021-06-09", "phase": 4},
    "Loki (Season 2)": {"released": "2023-10-05", "phase": 5},
    "Daredevil: Born Again (Season 1)": {"released": "2025-03-04", "phase": 5},
    "Daredevil: Born Again (Season 2)": {"released": "2026-03-24", "phase": 6},
}


def eprint(*args: Any, **kwargs: Any) -> None:
    print(*args, file=sys.stderr, **kwargs)


def fetch(name: str, url: str) -> IO[str]:
    os.makedirs("cache", exist_ok=True)
    safe_name = name.replace("/", "_")
    filename = os.path.join("cache", safe_name)
    try:
        return open(filename, encoding="utf-8")
    except FileNotFoundError:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req) as r:
            with open(filename, "w", encoding="utf-8") as f:
                f.write(r.read().decode("utf-8"))
            time.sleep(0.5)
    return open(filename, encoding="utf-8")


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


def get_page_content(page: dict[str, Any]) -> str:
    if page.get("missing"):
        raise ValueError(f"Wiki page not found: {page.get('title')!r}")
    rev: dict[str, Any] = page["revisions"][0]
    content = rev.get("content") if "content" in rev else rev.get("*")
    if not isinstance(content, str):
        raise ValueError(f"Missing revision content for {page.get('title')!r}")
    return content


def parse_wiki_json(r: IO[str], parser: Callable[[dict[str, Any]], None]) -> None:
    data = json.loads(r.read())
    pages = data["query"]["pages"]
    page_list = pages.values() if isinstance(pages, dict) else pages
    for page in page_list:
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


def split_character_roles(character_field: str) -> list[str]:
    """Split lines where one actor plays multiple linked characters (e.g. '[[A]] and [[B]]')."""
    # Split on ', ' or ' and ' only before another wiki link (keeping '[[A]]/[[B]]' intact)
    parts = re.split(r"(?:\s*,\s*|\s+and\s+)(?=\[\[)", character_field)
    return [part.strip() for part in parts if part.strip()]


def parse_cast(cast: str) -> list[tuple[str, str]]:
    actors: list[tuple[str, str]] = []
    for line in cast.splitlines():
        line = line.lstrip("*")
        if line == "":
            continue

        m = re.match(r"(.+?)\s+as\s+(.+)", line)
        if m:
            actor_raw = m.group(1)
            character_raw = m.group(2)
        else:
            actor_raw = character_raw = line

        actor = parse_wiki_link(actor_raw)

        for role in split_character_roles(character_raw):
            character = parse_wiki_link(role)

            # Filter out matches we don't know
            if is_tba(character):
                continue

            if is_heading(character):
                continue

            if character.lower().startswith(("himself", "herself")):
                character = actor

            actors.append((character, actor))
    return actors


Appearance = tuple[str, int | None]
CharacterMap = dict[str, set[Appearance]]


def parse_tv(
    page: dict[str, Any],
    characters_map: CharacterMap | None = None,
    *,
    max_season: int | None = None,
    single_season_label: bool = True,
) -> None:
    target = characters if characters_map is None else characters_map
    title = page["title"]
    content = get_page_content(page)

    # Find the cast section ==Cast==
    cast = between(content, r"==\s*Cast\s*==\n", r"\n==[^=]")
    if cast is None:
        cast = between(content, r"==\s*Cast\s*==\n", r"\Z")
    if cast is None:
        raise ValueError("failed to find cast in " + title)

    season = 1
    while True:
        if max_season is not None and season > max_season:
            break
        season_cast = between(cast, rf"===\s*Season {season}\s*===\n", r"\n(===[^=]|$)")
        if season_cast is None:
            # The very first season isn't found, so assume a single season TV show / special
            if season == 1:
                season_num: int | None = 1 if single_season_label else None
                for character, actor in parse_cast(cast):
                    character, actor = fix_character(character, actor)
                    if character in IGNORED_CHARACTERS:
                        continue
                    target.setdefault(character, set()).add((title, season_num))

            break

        for character, actor in parse_cast(season_cast):
            character, actor = fix_character(character, actor)
            if character in IGNORED_CHARACTERS:
                continue
            target.setdefault(character, set()).add((title, season))

        season += 1


def fix_character(character: str, actor: str) -> tuple[str, str]:
    if actor == "Stan Lee":
        character = "Stan Lee"

    if (character, actor) in ACTOR_CHARACTER_OVERRIDES:
        character = ACTOR_CHARACTER_OVERRIDES[(character, actor)]
    elif character in CHARACTER_RENAMES:
        character = CHARACTER_RENAMES[character]

    return character, actor


def parse_film(page: dict[str, Any], characters_map: CharacterMap | None = None) -> None:
    target = characters if characters_map is None else characters_map
    title = page["title"]
    content = get_page_content(page)
    cast = between(content, r"==\s*Cast\s*==\n", r"==")
    if cast is None:
        raise ValueError("failed to find cast in " + title)

    for character, actor in parse_cast(cast):
        character, actor = fix_character(character, actor)
        if character in IGNORED_CHARACTERS:
            continue
        target.setdefault(character, set()).add((title, None))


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


def filmTitle(film: str) -> str:
    film = film.replace(" (film)", "")
    film = film.replace(" (Netflix series)", "")
    film = film.replace(" (TV series)", "")
    film = film.replace(" (Disney+ series)", "")
    film = film.replace(" (Disney+ Special)", "")
    return film


def filmSeasonTitle(film: str, season: int | None) -> str:
    film = filmTitle(film)
    if season:
        return f"{film} (Season {season})"
    return film


def build_json_data(
    corpus: str,
    films_index: list[dict[str, str]],
    characters_map: CharacterMap,
) -> dict[str, Any]:
    json_films_by_title: dict[str, dict[str, Any]] = {}

    for _character, films in characters_map.items():
        for wiki_title, season in sorted(films, key=lambda x: (x[0], x[1] or 0)):
            title = filmTitle(wiki_title)
            long_title = filmSeasonTitle(wiki_title, season)
            if long_title in json_films_by_title:
                continue

            json_film: dict[str, Any] = {
                "name": long_title,
                "wiki": wiki_title,
                "characters": [],
            }

            # Find the entry in the films_index
            f = next((row for row in films_index if row[NAME_FIELD] == wiki_title), None)
            if not f:
                raise ValueError("failed to find film " + wiki_title)

            if season and "Series" not in f:
                json_film["series"] = title
            if season:
                json_film["season"] = season

            # Adds additional information, such as order, series, etc
            for key, value in f.items():
                key = key.lower()
                if key == "maxseason":
                    continue
                if key not in json_film:
                    if tryInt(value):
                        json_film[key] = int(value)
                    else:
                        json_film[key] = value

            if long_title in EXTRA:
                json_film.update(EXTRA[long_title])

            json_films_by_title[long_title] = json_film

    json_characters: list[dict[str, Any]] = []
    for character, films in characters_map.items():
        series_counts: defaultdict[str, int] = defaultdict(int)

        # Which series is this character in
        for name, season in films:
            title = filmSeasonTitle(name, season)
            series_counts[json_films_by_title[title]["series"]] += 1

        series = sorted(series_counts.items(), key=lambda x: (x[1], x[0]), reverse=True)
        mainseries = series[0][0]

        if corpus in ("film", "all"):  # TODO Change to 'if has series'
            # Skip characters who don't cross series
            # TODO Filter this client side
            if len(series) <= 1:
                eprint(f"discarding {character} from {sorted(films)}")
                continue

            # If Avengers is #1 make sure there isn't a more specific movie with an equal score
            if mainseries == "Avengers" and len(series) > 1 and series[0][1] == series[1][1]:
                mainseries = series[1][0]

            # There are characters who appeared in more other films, than their own!
            if character in MAINSERIES_RENAME:
                mainseries = MAINSERIES_RENAME[character]

        else:
            # Skip characters who aren't in more than one season / entry
            if len(films) <= 1:
                eprint(f"discarding {character} from {sorted(films)}")
                continue

            # If The Defenders is #1 make sure there isn't a more specific show with an equal score
            if mainseries == "The Defenders" and len(series) > 1 and series[0][1] == series[1][1]:
                mainseries = series[1][0]

            if character in MAINSERIES_RENAME and corpus == "disney":
                mainseries = MAINSERIES_RENAME[character]

        json_characters.append(
            {
                "name": character,
                "films": len(films),  # Number of films, or number of TV seasons.
                "series": len(series),  # Number of film series or TV series.
                "mainseries": mainseries,  # The main series they are associated with.
            }
        )
        for film, season in sorted(films, key=lambda x: (x[0], x[1] or 0)):
            title = filmSeasonTitle(film, season)
            json_films_by_title[title]["characters"].append(character)

    json_characters = sorted(json_characters, key=lambda character: character["name"])
    json_films = sorted(
        json_films_by_title.values(), key=lambda film: get(film, ["released", "name"])
    )

    return {
        "characters": json_characters,
        "films": json_films,
    }


def output_json(
    corpus: str,
    films_index: list[dict[str, str]],
    characters_map: CharacterMap,
) -> None:
    data = build_json_data(corpus, films_index, characters_map)
    print(json.dumps(data, indent="\t"))


characters: CharacterMap = {}


def load_csv_corpus(
    filename: str,
    characters_map: CharacterMap,
) -> tuple[str, list[dict[str, str]]]:
    films: list[dict[str, str]] = []
    with open(filename, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            films.append(row)

    corpus = os.path.splitext(os.path.basename(filename))[0]
    if corpus == "film":
        for film in films:
            with fetch_wiki_json(film[NAME_FIELD]) as page:
                parse_wiki_json(page, lambda p: parse_film(p, characters_map))
        # Ensure Stan Lee is in all Infinity Saga movies through Avengers: Endgame
        for film in films:
            if film.get("Released", "") <= "2019-04-27":
                characters_map.setdefault("Stan Lee", set()).add((film[NAME_FIELD], None))
    elif corpus in ("abc", "netflix", "disney"):
        single_label = corpus in ("abc", "netflix")
        for film in films:
            max_season = int(film["MaxSeason"]) if film.get("MaxSeason") else None

            def _tv_parser(
                page: dict[str, Any],
                ms: int | None = max_season,
            ) -> None:
                parse_tv(
                    page,
                    characters_map,
                    max_season=ms,
                    single_season_label=single_label,
                )

            with fetch_wiki_json(film[NAME_FIELD]) as page:
                parse_wiki_json(page, _tv_parser)
    else:
        raise ValueError(f"Invalid corpus {corpus}")

    return corpus, films


def main() -> None:
    if len(sys.argv) < 2:
        print(f"{sys.argv[0]} <csv file> [<csv file> ...]")
        sys.exit(0)

    characters.clear()
    filenames = sys.argv[1:]
    all_films: list[dict[str, str]] = []
    corpora: list[str] = []
    for filename in filenames:
        corpus_name, films = load_csv_corpus(filename, characters)
        corpora.append(corpus_name)
        all_films.extend(films)

    corpus = corpora[0] if len(corpora) == 1 else "all"
    output_json(corpus, all_films, characters)


if __name__ == "__main__":
    main()
