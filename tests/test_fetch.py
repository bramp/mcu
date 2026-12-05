import io
import json
from pathlib import Path

import pytest

import fetch

REPO_ROOT = Path(__file__).resolve().parent.parent


def test_between_extracts_substring() -> None:
    content = "intro\n==Cast==\n*Actor as Hero\n==Production==\nmore"
    assert fetch.between(content, r"==\s*Cast\s*==\n", r"\n==[^=]") == "*Actor as Hero"


def test_between_returns_none_when_missing() -> None:
    assert fetch.between("hello world", r"==Cast==", r"==") is None
    assert fetch.between("==Cast==\n*Hero", r"==Cast==", r"==End==") is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("[[Robert Downey Jr.]]", "Robert Downey Jr."),
        ("[[Anthony Stark|Tony Stark]]", "Tony Stark"),
        ("[[Anthony Stark|Tony Stark]]/[[Iron Man Armor|Iron Man]]", "Iron Man"),
        ("[[Wanda Maximoff|Wanda Maximoff/Scarlet Witch]]", "Scarlet Witch"),
        ("Plain Text", "Plain Text"),
    ],
)
def test_parse_wiki_link(raw: str, expected: str) -> None:
    assert fetch.parse_wiki_link(raw) == expected


def test_parse_cast_filters_tba_headings_and_handles_himself() -> None:
    cast_wikitext = """
===Main Cast===
*[[Robert Downey Jr.]] as [[Anthony Stark|Tony Stark]]/[[Iron Man Armor|Iron Man]]
*[[Stan Lee]] as Himself
*[[Some Actor]] as TBA
*[[Other Actor]] as ''to be added''
"""
    parsed = fetch.parse_cast(cast_wikitext)
    assert parsed == [
        ("Iron Man", "Robert Downey Jr."),
        ("Stan Lee", "Stan Lee"),
    ]


def test_parse_cast_handles_multiple_characters_per_actor() -> None:
    cast_wikitext = "\n".join(
        [
            "*[[Benedict Cumberbatch]] as "
            "[[Stephen Strange|Stephen Strange/Doctor Strange]] and [[Dormammu]]",
            "*[[Paul Bettany]] as "
            "[[Just A Rather Very Intelligent System|J.A.R.V.I.S.]]\u00a0and\u00a0[[Vision]]",
            "*[[Clark Gregg]] as [[Phillip Coulson|Phil Coulson]], "
            "[[Pachakutiq|Pachakutiq/Sarge]] and [[Phillip Coulson (LMD)|Phil Coulson LMD]]",
        ]
    )
    parsed = fetch.parse_cast(cast_wikitext)
    assert parsed == [
        ("Doctor Strange", "Benedict Cumberbatch"),
        ("Dormammu", "Benedict Cumberbatch"),
        ("J.A.R.V.I.S.", "Paul Bettany"),
        ("Vision", "Paul Bettany"),
        ("Phil Coulson", "Clark Gregg"),
        ("Sarge", "Clark Gregg"),
        ("Phil Coulson LMD", "Clark Gregg"),
    ]


def test_parse_wiki_json_supports_v1_and_v2() -> None:
    seen: list[str] = []
    v2 = io.StringIO(
        json.dumps(
            {
                "query": {
                    "pages": [
                        {
                            "title": "Iron Man (film)",
                            "revisions": [{"content": "==Cast==\n*A as [[Tony Stark]]\n==End=="}],
                        }
                    ]
                }
            }
        )
    )
    fetch.parse_wiki_json(v2, lambda page: seen.append(fetch.get_page_content(page)))

    v1 = io.StringIO(
        json.dumps(
            {
                "query": {
                    "pages": {
                        "123": {
                            "title": "Iron Man (film)",
                            "revisions": [{"*": "==Cast==\n*A as [[Tony Stark]]\n==End=="}],
                        }
                    }
                }
            }
        )
    )
    fetch.parse_wiki_json(v1, lambda page: seen.append(fetch.get_page_content(page)))
    assert len(seen) == 2
    assert seen[0] == seen[1]


def test_get_page_content_raises_on_missing_page() -> None:
    with pytest.raises(ValueError, match="Wiki page not found"):
        fetch.get_page_content({"title": "Missing Film", "missing": True})


def test_fix_character_renames_and_stan_lee() -> None:
    assert fetch.fix_character("Tony Stark", "Robert Downey Jr.") == (
        "Iron Man",
        "Robert Downey Jr.",
    )
    assert fetch.fix_character("Bruce Banner", "Mark Ruffalo") == ("Hulk", "Mark Ruffalo")
    assert fetch.fix_character("Rescue", "Gwyneth Paltrow") == ("Pepper Potts", "Gwyneth Paltrow")
    assert fetch.fix_character("Captain America", "Anthony Mackie") == (
        "Sam Wilson",
        "Anthony Mackie",
    )
    assert fetch.fix_character("Black Widow", "Florence Pugh") == (
        "Yelena Belova",
        "Florence Pugh",
    )
    assert fetch.fix_character("Black Panther", "Letitia Wright") == (
        "Shuri",
        "Letitia Wright",
    )
    assert fetch.fix_character("Security Guard", "Stan Lee") == ("Stan Lee", "Stan Lee")
    assert fetch.fix_character("Nick Fury", "Samuel L. Jackson") == (
        "Nick Fury",
        "Samuel L. Jackson",
    )


def test_build_json_data_filters_and_sorts() -> None:
    films_index = [
        {"Name": "Iron Man (film)", "Series": "Iron Man", "Phase": "1", "Released": "2008-05-02"},
        {
            "Name": "The Avengers (film)",
            "Series": "Avengers",
            "Phase": "1",
            "Released": "2012-05-04",
        },
    ]
    chars: fetch.CharacterMap = {}
    fetch.parse_film(
        {
            "title": "Iron Man (film)",
            "revisions": [
                {
                    "content": (
                        "==Cast==\n"
                        "*[[Robert Downey Jr.]] as [[Tony Stark]]\n"
                        "*[[Jeff Bridges]] as [[Obadiah Stane]]\n"
                        "==Production=="
                    )
                }
            ],
        },
        chars,
    )
    fetch.parse_film(
        {
            "title": "The Avengers (film)",
            "revisions": [
                {
                    "content": (
                        "==Cast==\n"
                        "*[[Robert Downey Jr.]] as [[Anthony Stark|Tony Stark]]/[[Iron Man]]\n"
                        "==Production=="
                    )
                }
            ],
        },
        chars,
    )

    data = fetch.build_json_data("film", films_index, chars)
    assert data["characters"] == [
        {"name": "Iron Man", "films": 2, "series": 2, "mainseries": "Iron Man"}
    ]
    assert [f["name"] for f in data["films"]] == ["Iron Man", "The Avengers"]
    assert data["films"][0]["characters"] == ["Iron Man"]
    assert data["films"][1]["characters"] == ["Iron Man"]


def test_film_title_helpers() -> None:
    assert fetch.filmTitle("Iron Man (film)") == "Iron Man"
    assert fetch.filmTitle("Daredevil (Netflix series)") == "Daredevil"
    assert fetch.filmTitle("Inhumans (TV series)") == "Inhumans"
    assert fetch.filmTitle("Loki (Disney+ series)") == "Loki"
    assert fetch.filmTitle("Werewolf by Night (Disney+ Special)") == "Werewolf by Night"
    assert fetch.filmSeasonTitle("Daredevil (Netflix series)", 2) == "Daredevil (Season 2)"
    assert fetch.filmSeasonTitle("Iron Man (film)", None) == "Iron Man"


@pytest.mark.parametrize(
    "filename", ["film.json", "disney.json", "all.json", "abc.json", "netflix.json"]
)
def test_committed_datasets_integrity(filename: str) -> None:
    path = REPO_ROOT / filename
    data = json.loads(path.read_text(encoding="utf-8"))

    assert "characters" in data
    assert "films" in data
    assert len(data["characters"]) > 0
    assert len(data["films"]) > 0

    char_names = [c["name"] for c in data["characters"]]
    assert len(char_names) == len(set(char_names)), f"Duplicate characters in {filename}"
    char_set = set(char_names)

    film_names = [f["name"] for f in data["films"]]
    assert len(film_names) == len(set(film_names)), f"Duplicate films in {filename}"

    appearances: dict[str, int] = {name: 0 for name in char_set}
    for film in data["films"]:
        assert "series" in film
        assert "characters" in film
        for name in film["characters"]:
            assert name in char_set, f"Unknown character {name!r} in {film['name']}"
            appearances[name] += 1

    for character in data["characters"]:
        assert character["films"] == appearances[character["name"]]
        assert character["series"] >= 1
        assert character["mainseries"]
