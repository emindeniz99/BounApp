"""all.json: the file the Menü tab searches and counts.

It is made at deploy time from the published files, so a mistake here
shows wrong statistics without any day file being wrong.
"""

import json

from job import bundle
from job.files import Store, validators

ARCHIVE_DAY = {
    "date": "2019-01-05",
    "origin": "archive:YemekOcak",
    "meals": {"lunch": {"standard": ["legacy:corbalar/saray-corba"]}},
    "dishes": {"legacy:corbalar/saray-corba": {"name": "Saray Çorba", "category": "soup"}},
}
NEW_DAY = {
    "date": "2026-12-09",
    "origin": "yemekhane",
    "meals": {"lunch": {"standard": ["1", "1318"], "vegan": ["1"]}},
    "dishes": {
        "1": {"name": "Saray Çorba", "category": "soup", "kcal": 160, "ingredients": ["Yoğurt"]},
        "1318": {"name": "Et Haşlama", "category": "main"},
    },
}
CATALOG = {
    "dishes": {
        "1": {"name": "Saray Çorba", "display_name": "Saray Çorbası", "category": "soup", "kcal": 160, "ingredients": ["Yoğurt"],
              "allergens": ["milk"], "url": "https://yemekhane.bogazici.edu.tr/x/1",
              "first_served": "2019-01-05", "last_served": "2026-12-09", "times_served": 2},
        "1318": {"name": "Et Haşlama", "category": "main",
                 "first_served": "2026-12-09", "last_served": "2026-12-09", "times_served": 1},
    },
    "aliases": {"legacy:corbalar/saray-corba": "1"},
    "keys": {"krotonlu domates çorba": "krutonlu domates çorba"},
    "new_names": [],
}
MONTHS = [
    {"month": "2026-12", "origin": "sinebu", "screenings": [
        {"date": "2026-12-04", "time": "21:30", "title": "AKIRA"},
        {"date": "2026-12-04", "time": "19:00", "title": "EN SEVDİĞİM / THE BELOVED"},
    ]},
    {"month": "2019-03", "origin": "archive:cati", "screenings": [{"date": "2019-03-01", "title": "MASUM"}]},
]


def test_archive_days_name_dishes_by_their_current_id():
    # Counting dish 1 over all.json must find 2019 too, as dishes.json does.
    doc = bundle.build({d["date"]: d for d in (ARCHIVE_DAY, NEW_DAY)}, CATALOG, MONTHS)
    assert doc["days"]["2019-01-05"] == {"lunch": {"standard": ["1"]}}
    assert doc["days"]["2026-12-09"] == {"lunch": {"standard": ["1", "1318"], "vegan": ["1"]}}


def test_dishes_keep_what_search_and_statistics_need_and_nothing_heavier():
    doc = bundle.build({}, CATALOG, [])
    assert doc["dishes"]["1"] == {"name": "Saray Çorba", "display_name": "Saray Çorbası", "category": "soup", "kcal": 160,
                                  "first_served": "2019-01-05", "last_served": "2026-12-09", "times_served": 2}


def test_the_spelling_groups_come_along_so_search_joins_what_the_catalog_joined():
    # The app reads all.json alone on the Menü tab; without "keys" it would
    # count "Krotonlu" and "Krutonlu" as two dishes there.
    assert bundle.build({}, CATALOG, [])["keys"] == CATALOG["keys"]
    # A catalog written before the groups has none: no spelling is joined.
    old = {"dishes": CATALOG["dishes"], "aliases": CATALOG["aliases"]}
    assert bundle.build({}, old, [])["keys"] == {}


def test_screenings_of_every_month_come_in_date_and_time_order():
    titles = [s["title"] for s in bundle.build({}, CATALOG, MONTHS)["screenings"]]
    assert titles == ["MASUM", "EN SEVDİĞİM / THE BELOVED", "AKIRA"]


def test_a_days_dishes_name_every_dish_of_that_day_and_no_other():
    # The app shows the day by this file alone, so a dish missing here loses
    # its display name; a dish too many is weight on a slow phone.
    doc = bundle.day_dishes(ARCHIVE_DAY, CATALOG)
    assert doc["dishes"] == {"1": CATALOG["dishes"]["1"]}
    assert doc["aliases"] == {"legacy:corbalar/saray-corba": "1"}
    assert bundle.day_dishes(NEW_DAY, CATALOG)["dishes"] == CATALOG["dishes"]


def test_a_days_dishes_carry_every_spelling_a_favorite_can_be_saved_under():
    # The heart on the menu compares groups: a phone may hold the name the
    # dish had last year, which no menu of this day writes.
    keys = {"krotonlu domates çorba": "krutonlu domates çorba", "krutonlu domates çorba": "krutonlu domates çorba",
            "arpa şehriyeli çorba": "arpa şehriye çorba"}
    day = {"date": "2026-12-10", "meals": {}, "dishes": {"7": {"name": "Krutonlu Domates Çorbası", "category": "soup"}}}
    doc = bundle.day_dishes(day, {**CATALOG, "keys": keys})
    assert doc["keys"] == {"krotonlu domates çorba": "krutonlu domates çorba", "krutonlu domates çorba": "krutonlu domates çorba"}


def test_main_writes_a_file_its_schema_accepts(tmp_path):
    store = Store(tmp_path)
    store.write("days/2019/2019-01-05.json", ARCHIVE_DAY, "day.schema.json")
    store.write("days/2026/2026-12-09.json", NEW_DAY, "day.schema.json")
    store.write("dishes.json", CATALOG, "dishes.schema.json")
    for m in MONTHS:
        store.write(f"cinema/{m['month']}.json", m, "cinema.schema.json")
    assert bundle.main(tmp_path) == 0
    doc = json.loads((tmp_path / "all.json").read_text(encoding="utf-8"))
    assert list(validators()["all.schema.json"].iter_errors(doc)) == []
    assert doc["days"]["2019-01-05"] == {"lunch": {"standard": ["1"]}}
    for date in ("2019/2019-01-05", "2026/2026-12-09"):
        dishes = json.loads((tmp_path / f"dishes/{date}.json").read_text(encoding="utf-8"))
        assert list(validators()["dishes.schema.json"].iter_errors(dishes)) == []
    # The archive page counts films and months from this list alone.
    screenings = json.loads((tmp_path / "screenings.json").read_text(encoding="utf-8"))
    assert list(validators()["screenings.schema.json"].iter_errors(screenings)) == []
    assert screenings == {"screenings": doc["screenings"]}
