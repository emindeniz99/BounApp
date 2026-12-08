"""A fake university site served from the fixtures, for whole-run tests.

Menus: October and November 2026 lunch and dinner as served on 2026-12-06,
and 2026-12-05 to 12-08 of all three feeds as served on 2026-12-07. Dish
pages: the four trimmed live pages; any other id gets a page that lists
neither kcal nor ingredients, like most drinks and fruit. Mekik: the index
and all 13 route pages in Turkish and English, trimmed to <main>, as served
on 2026-12-07.
İETT: 59RK's and 59HS's route pages (trimmed to the hidden inputs and the
notes), timetables and notices as served on 2026-12-07 around 19:00.
Announcements: the sitemap of 2026-12-07 cut to the three announcements
saved as pages. Home page: as served on 2026-12-08, trimmed to its price
box. Events: the four event lists as served on 2026-12-07 for the job's
window (2025-12-07 to 2027-06-05). Films: SineBU's editor page of
2026-12-07 trimmed to the article, and Wikidata's answer of the same day to
the films query, cut to the program's films and two other films by their
directors. TMDB is never called here: the whole-run tests run without a token.
"""

import datetime
import json
import re
import urllib.parse
from pathlib import Path

from job import academic, announcements, cinema, events, films, iett, menu, prices, shuttle

FIXTURES = Path(__file__).with_name("fixtures")
NOW = datetime.datetime(2026, 12, 7, 3, 0, tzinfo=datetime.UTC)  # 06:00 in Istanbul
TODAY = datetime.date(2026, 12, 7)
PROGRAM_FILE = "https://mediastore.cc.bogazici.edu.tr/web/userfiles/files/Program_Kasim_Aralik_2026_SineBU_v2.xlsx"


def fixture(name):
    return (FIXTURES / name).read_bytes()


TYPES = json.loads(fixture("json_calendar_types_2026-12-05_08.json"))
FEEDS = {
    ("2026-10", ""): json.loads(fixture("json_calendar_2026-10.json")),
    ("2026-11", ""): json.loads(fixture("json_calendar_2026-11.json")),
    **{("2026-12", kind): items for kind, items in TYPES.items()},
}
PAGES = {i: fixture(f"dish_{i}.html") for i in ("384", "401", "420", "72")}
ANNOUNCEMENTS = {i: fixture(f"announcement_{i}.html") for i in ("8981", "6973", "6742")}
EVENTS = json.loads(fixture("takvim_2026-12-07.json"))


def announcement_sitemap(ids=tuple(ANNOUNCEMENTS)):
    """The saved sitemap with only the <url> entries of these ids."""
    xml = fixture("announcements_sitemap_2026-12-07.xml").decode()

    def entry(m):
        return m[0] if re.search(r"/(\d+)</loc>", m[0])[1] in ids else ""

    return re.sub(r"<url>.*?</url>", entry, xml, flags=re.S).encode()


def empty_page(dish_id):
    return re.sub(rb"/meyve/72\"", f'/x/{dish_id}"'.encode(), fixture("dish_72.html"))


class Site:
    """get(url) for the job; records every URL and can be told to fail a source."""

    def __init__(self, feeds=None, broken=()):
        self.feeds = FEEDS if feeds is None else feeds
        self.broken = broken  # URL prefixes that raise
        self.calls = []

    def dish_pages(self):
        return [u for u in self.calls if u.startswith(menu.DISH_PAGES + "/")]

    def __call__(self, url, form=None, headers=None):
        self.calls.append(url)
        if any(url.startswith(prefix) for prefix in self.broken):
            raise OSError(f"connection refused: {url}")
        if form is not None:
            if url == films.SPARQL and "mwapi" in form["query"]:  # archive titles, searched by name
                return fixture("wikidata_archive_2026-12-07.json")
            if url == films.SPARQL:
                return fixture("wikidata_films_2026-12-07.json")
            if url != iett.TIMES:
                raise AssertionError(f"unexpected POST to {url}")
            return fixture(f"iett/times_{form['hCode']}.html")
        if url.startswith(menu.CALENDAR_URL + "?"):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query, keep_blank_values=True))
            return json.dumps(self.feeds.get((q["date"][:7], q["type"]), [])).encode()
        if url.startswith(menu.DISH_PAGES + "/"):
            dish_id = url.rsplit("/", 1)[1]
            return PAGES.get(dish_id) or empty_page(dish_id)
        if url == cinema.PROGRAM_PAGE:
            return f'<a href="{PROGRAM_FILE}">Program</a>'.encode()
        if url == PROGRAM_FILE:
            return fixture("sinebu_program_2026-11_12.xlsx")
        if url.startswith(academic.JSON_URL + "?"):
            return fixture("akademiktakvim_2026-12-07.json")
        if url == shuttle.INDEX:
            return fixture("mekik/index_tr.html")
        if url.startswith(shuttle.INDEX + "route.php?"):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
            return fixture(f"mekik/route_{q['id']}_{q['lang']}.html")
        if url.startswith(events.SITE + "/") and "/json?" in url:
            lang = url.split("/")[3]
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
            return json.dumps(EVENTS[f"{lang}-{q['type']}"]).encode()
        if url.startswith(iett.SITE + "/RouteDetail?"):
            return fixture(f"iett/route_{url.rsplit('=', 1)[1]}.html")
        if url.startswith(iett.SITE + "/tr/RouteStation/GetLineStatus?"):
            return fixture(f"iett/status_{url.rsplit('=', 1)[1]}.json")
        if url == films.EDITOR_PAGE:
            return fixture("sinebu_editor_2026-12-07.html")
        if url == announcements.SITEMAP:
            return announcement_sitemap()
        if url == prices.HOME:
            return fixture("home_2026-12-08.html")
        if url.startswith(announcements.SITE + "/tr/announcements/"):
            return ANNOUNCEMENTS[url.rsplit("/", 1)[1]]
        raise AssertionError(f"unexpected URL {url}")
