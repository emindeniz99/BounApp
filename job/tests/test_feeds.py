"""menu.rss, today.txt and the yearly CSV files: what other students' readers,
Shortcuts and spreadsheets get from boun.app.

They are made at deploy time from the published files, so a mistake here
reaches every subscriber without any day file being wrong.
"""

import csv
import datetime
import io
import xml.etree.ElementTree as ET

from job import feeds
from job.files import Store


def menu_day(date, lunch=True, dinner=True, breakfast=False):
    meals = {}
    if breakfast:
        meals["breakfast"] = {"standard": ["9"]}
    if lunch:
        meals["lunch"] = {"standard": ["1", "2", "3"], "vegan": ["1", "4"]}
    if dinner:
        meals["dinner"] = {"standard": ["5"]}
    return {
        "date": date,
        "origin": "yemekhane",
        "meals": meals,
        "dishes": {
            "1": {"name": "Mercimek Çorba", "category": "soup", "kcal": 160},
            "2": {"name": "Et Haşlama", "category": "main", "kcal": 410},
            "3": {"name": "Ayran, büyük", "category": "extra"},  # a comma inside a name
            "4": {"name": "Ispanak & Pirinç", "category": "main"},  # markup-like text
            "5": {"name": "İzmir Köfte", "category": "main"},
            "9": {"name": "Simit", "category": "extra"},
        },
    }


def days(*dated):
    return {d["date"]: d for d in dated}


# 22:30 UTC on 7 December is already 8 December in Istanbul: every file
# must follow the cafeteria's date, not the runner's.
NOW = datetime.datetime(2026, 12, 7, 22, 30, tzinfo=datetime.UTC)


def items(text):
    root = ET.fromstring(text)
    return root.find("channel").findall("item")


def test_feed_covers_the_last_14_and_next_7_days_of_istanbul_newest_first():
    data = days(*(menu_day(f"2026-11-{d:02d}") for d in range(20, 31)), *(menu_day(f"2026-12-{d:02d}") for d in range(1, 20)))
    links = [i.findtext("link") for i in items(feeds.rss(data, NOW))]
    assert links[0] == "https://boun.app/beta/menu/?date=2026-12-15"  # 8 Dec + 7
    assert links[-1] == "https://boun.app/beta/menu/?date=2026-11-24"  # 8 Dec - 14
    assert len(links) == 22


def test_feed_item_is_one_day_in_turkish_with_both_meals_and_escaped_names():
    (item,) = items(feeds.rss(days(menu_day("2026-12-08")), NOW))
    assert item.findtext("title") == "8 Aralık 2026 Salı"
    assert item.findtext("guid") == item.findtext("link")
    assert item.findtext("pubDate") == "Tue, 08 Dec 2026 00:00:00 +0300"
    # The description is HTML a reader renders: a dish name must not become markup.
    assert item.findtext("description") == (
        "<p><strong>Öğle</strong><br>Mercimek Çorba<br>Et Haşlama (Alternatif: Ispanak &amp; Pirinç)<br>Ayran, büyük</p>"
        "<p><strong>Akşam</strong><br>İzmir Köfte</p>"
    )


def test_feed_skips_a_day_with_only_breakfast():
    data = days(menu_day("2026-12-08", lunch=False, dinner=False, breakfast=True), menu_day("2026-12-09"))
    assert [i.findtext("title") for i in items(feeds.rss(data, NOW))] == ["9 Aralık 2026 Çarşamba"]


def test_feed_names_itself_for_readers_that_check():
    channel = ET.fromstring(feeds.rss({}, NOW)).find("channel")
    assert channel.findtext("language") == "tr"
    self_link = channel.find("{http://www.w3.org/2005/Atom}link")
    assert self_link.get("href") == "https://boun.app/api/v2/menu.rss" and self_link.get("rel") == "self"


def test_today_text_reads_istanbul_today_lunch_and_dinner_aloud():
    data = days(menu_day("2026-12-07"), menu_day("2026-12-08", dinner=False))
    assert feeds.today_text(data, NOW) == (
        "Bugün 8 Aralık Salı.\n"
        "Öğle: Mercimek Çorba, Et Haşlama (Alternatif: Ispanak & Pirinç), Ayran, büyük.\n"
    )


def test_today_text_says_so_when_there_is_no_menu():
    data = days(menu_day("2026-12-08", lunch=False, dinner=False, breakfast=True))
    assert feeds.today_text(data, NOW) == "Bugün 8 Aralık Salı.\nYemekhane menüsü yok.\n"


CATALOG = {
    "dishes": {
        "1": {"name": "Mercimek Çorba", "name_en": "Lentil Soup", "category": "soup",
              "first_served": "2019-01-02", "last_served": "2026-12-08", "times_served": 3},
    },
    "aliases": {"legacy:corbalar/mercimek-corba": "1"},
}
ARCHIVE_DAY = {
    "date": "2019-01-02",
    "origin": "archive:YemekOcak",
    "meals": {"lunch": {"standard": ["legacy:corbalar/mercimek-corba"], "vegetarian": ["name:nohut"]}},
    "dishes": {
        "legacy:corbalar/mercimek-corba": {"name": "Mercimek Çorbası", "category": "soup"},
        "name:nohut": {"name": "Nohut", "category": "main"},
    },
}


def read_csv(data):
    assert data.startswith(b"\xef\xbb\xbf")  # the BOM: without it Excel shows "Ã‡orba"
    return list(csv.reader(io.StringIO(data[3:].decode("utf-8"), newline="")))


def test_csv_has_one_file_per_year_and_a_row_per_dish_of_each_variant():
    files = feeds.csv_files(days(ARCHIVE_DAY, menu_day("2026-12-08", breakfast=True)), CATALOG)
    assert sorted(files) == ["2019", "2026"]
    rows = read_csv(files["2026"])
    assert rows[0] == ["date", "meal", "variant", "category", "name", "name_en", "kcal", "dish_id"]
    assert [r[1:3] + [r[7]] for r in rows[1:]] == [
        ["breakfast", "standard", "9"],
        ["lunch", "standard", "1"], ["lunch", "standard", "2"], ["lunch", "standard", "3"],
        ["lunch", "vegan", "1"], ["lunch", "vegan", "4"],
        ["dinner", "standard", "5"],
    ]
    assert rows[1 + 3] == ["2026-12-08", "lunch", "standard", "extra", "Ayran, büyük", "", "", "3"]


def test_csv_counts_a_renumbered_dish_under_its_current_id_with_the_name_of_that_day():
    rows = read_csv(feeds.csv_files(days(ARCHIVE_DAY), CATALOG)["2019"])
    assert rows[1] == ["2019-01-02", "lunch", "standard", "soup", "Mercimek Çorbası", "Lentil Soup", "", "1"]
    assert rows[2] == ["2019-01-02", "lunch", "vegetarian", "main", "Nohut", "", "", "name:nohut"]


def test_main_writes_every_file_into_the_published_folder(tmp_path):
    store = Store(tmp_path)
    for d in (ARCHIVE_DAY, menu_day("2026-12-08")):
        store.write(f"days/{d['date'][:4]}/{d['date']}.json", d, "day.schema.json")
    store.write("dishes.json", CATALOG, "dishes.schema.json")
    assert feeds.main(tmp_path, NOW) == 0
    assert len(items((tmp_path / "menu.rss").read_text(encoding="utf-8"))) == 1
    assert (tmp_path / "today.txt").read_text(encoding="utf-8").startswith("Bugün 8 Aralık Salı.\nÖğle: ")
    assert sorted(p.name for p in (tmp_path / "csv").iterdir()) == ["2019.csv", "2026.csv"]
