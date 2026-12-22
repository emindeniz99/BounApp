"""dishes.json: one entry per dish with its history and allergen hints.

Allergen hints are shown as "içerebilir, listeye göre": a missed keyword
hides an allergen from a student, and a false one teaches them to ignore
the hints, so both directions are tested on real ingredient wording.
"""

import json
from pathlib import Path

import pytest

from job import dishes, menu
from job.files import validators
from job.tests.fakes import FEEDS, TYPES

# The same file app/src/lib/favorites.test.ts reads: one rule in two languages.
KEYS = json.loads((Path(__file__).parent / "fixtures" / "dish_keys.json").read_text(encoding="utf-8"))

# Ingredient lists as dish pages write them (Mücver, Kol Böreği, Mahluta Çorba).
MUCVER = ["Kabak", "Karnabahar", "Brokoli", "Yoğurt", "Havuç", "Patates", "Un", "Sıvıyağ", "Tuz", "Dereotu"]
KOL_BOREGI = ["Yufka", "Patates", "Yoğurt", "Sıvıyağ", "Süt", "Yumurta", "Tuz"]


@pytest.mark.parametrize(
    ("ingredients", "expected"),
    [
        (MUCVER, ["gluten", "milk"]),
        (KOL_BOREGI, ["gluten", "eggs", "milk"]),
        (["Kırmızı Mercimek 30 gr", "Sıvıyağ 5 gr", "Un 5 gr"], ["gluten"]),
        # Suffixes and the softened consonant still count.
        (["Buğday Unu", "Ekmeği", "Yoğurdu", "Fındığı", "Ton Balığı"], ["gluten", "fish", "milk", "nuts"]),
        # Capitals lowercase the Turkish way (İ to i), as the pages write some lists.
        (["İRMİK", "SÜZME YOĞURT"], ["gluten", "milk"]),
        (
            ["Susam", "Tahin", "Hardal", "Kereviz", "Soya Sosu", "Antep Fıstığı"],
            ["gluten", "soy", "nuts", "celery", "mustard", "sesame"],  # soy sauce is brewed with wheat
        ),
        (["Yer Fıstığı"], ["peanuts"]),
        (["Tırnak Pide", "Bisküvi", "Kadayıf", "Galeta Unu"], ["gluten"]),
        # The fish by its kind, and foods made with an allergen the list does not spell out:
        # the lists of Balık Pane, Sebzeli Kuskus, Etsiz Mantı and Supangle (December 2026).
        (["Mezgit Fileto Pane", "Patates", "Sıvıyağ"], ["gluten", "eggs", "fish"]),
        (["Kuskus", "Havuç", "Sıvıyağ"], ["gluten"]),
        (["Yoğurt", "Donuk Mantı", "Sıvıyağ"], ["gluten", "eggs", "milk"]),
        (["Süt", "Şeker", "Pralin", "Nişasta"], ["milk", "nuts"]),
        # The university's own misspellings.
        (["Mayanoz", "Labna", "Petibör Biküvi"], ["gluten", "eggs", "milk"]),
    ],
)
def test_keywords_find_the_allergens_the_list_names(ingredients, expected):
    assert dishes.allergens(ingredients) == expected


@pytest.mark.parametrize(
    "ingredients",
    [
        ["Turunç", "Kimyon", "Zerdeçal"],  # "un" inside a word is not flour
        ["Mısır Unu", "Pirinç Unu"],  # flours without gluten
        ["Hindistan Cevizi"],  # coconut is not a tree nut
        ["Antep Biberi", "Pul Biber"],  # a pepper from Antep is not a pistachio
        ["Bal", "Balkabağı"],  # honey and pumpkin are not fish
        ["Çam Fıstık"],  # pine nuts are not among the EU's tree nuts
        ["Arpacık Soğan", "Kekik"],  # shallots are not barley, thyme is not cake
        ["Kajun Baharatı", "Kaju Baharat"],  # Cajun spice, spelled as cashew once
    ],
)
def test_words_that_only_look_like_a_keyword_give_no_hint(ingredients):
    assert dishes.allergens(ingredients) == []


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        # Dishes the university never gave a list; the name says it.
        ("Ton Balıklı Salata", ["fish"]),
        ("Simit", ["gluten", "sesame"]),
        ("Labne Peynir", ["milk"]),
        ("Etsiz Mantı", ["gluten", "eggs", "soy", "milk"]),  # this kitchen fills it with soy ("Soya Kıymalı Mantı")
        # Flour or bread is in 89 of the 92 soups and 50 of the 55 köfte with a list, so one without a list gets the hint.
        ("Kış Sebzeli Çorba", ["gluten"]),
        ("Kuru Köfte", ["gluten"]),
        ("Fındık Mantarlı Tavuk", []),  # button mushrooms are not hazelnuts
        ("Hindistan Cevizli Muhallebi", ["milk"]),
    ],
)
def test_a_name_gives_the_allergens_it_says_and_no_others(name, expected):
    assert dishes.allergens([], name) == expected


def test_every_ingredient_and_name_of_the_history_has_its_reviewed_hints():
    """The app runs the same rule on the day's list; its allergens.test.ts checks this file too."""
    text = (Path(__file__).parent / "fixtures" / "allergens.txt").read_text(encoding="utf-8")
    ingredients, names = text.split("# Ingredients")[1].split("# Dish names")
    wrong = []
    for part, hints in ((ingredients, lambda w: dishes.allergens([w])), (names, lambda w: dishes.allergens([], w))):
        rows = [line.split(" | ") for line in part.splitlines() if " | " in line]
        assert len(rows) > 300
        wrong += [(w, h, hints(w)) for w, h in rows if (", ".join(hints(w)) or "-") != h]
    assert wrong == []


def day(date, dish_id, **dish):
    return {"date": date, "origin": "yemekhane", "meals": {}, "dishes": {dish_id: {"name": "Mücver", **dish}}}


def test_catalog_keeps_history_and_the_latest_facts():
    days = {
        "2026-11-01": day("2026-11-01", "420", category="extra", kcal=200, ingredients=MUCVER),
        "2026-11-15": day("2026-11-15", "420", category="main", kcal=230, ingredients=[]),
        "2026-12-08": day("2026-12-08", "420", category="main", url="https://yemekhane.bogazici.edu.tr/x/420"),
    }
    old = {"dishes": {"420": {"name": "Mücver", "name_en": "Zucchini fritters", "category": "main"}}}
    entry = dishes.build(days, old, groups={})["dishes"]["420"]
    assert entry == {
        "name": "Mücver",
        "display_name": "Mücver",  # no group names it: the raw name, tidied
        "name_en": "Zucchini fritters",  # translated by hand; a rebuild must not lose it
        "category": "main",  # served as main twice, as extra once
        "kcal": 230,  # the latest day that states it
        "ingredients": MUCVER,  # the latest list that names anything
        "allergens": ["gluten", "milk"],
        "url": "https://yemekhane.bogazici.edu.tr/x/420",
        "first_served": "2026-11-01",
        "last_served": "2026-12-08",
        "times_served": 3,
    }


def test_dish_without_ingredients_has_no_allergen_hints_rather_than_an_empty_list():
    # An empty hint list would read as "contains nothing"; no list means "not known".
    days = {"2026-12-08": day("2026-12-08", "72", category="extra", ingredients=[], name="Pırasa Yemeği")}
    assert "allergens" not in dishes.build(days, None)["dishes"]["72"]


def test_dish_without_ingredients_has_the_hints_its_name_gives():
    days = {"2026-12-09": day("2026-12-09", "73", category="extra", ingredients=[], name="Ton Balıklı Salata")}
    entry = dishes.build(days, None)["dishes"]["73"]
    assert (entry["allergens"], entry["ingredients"]) == (["fish"], [])


def test_category_tie_goes_to_the_most_recent():
    days = {
        "2026-11-01": day("2026-11-01", "7", category="side"),
        "2026-11-02": day("2026-11-02", "7", category="main"),
    }
    assert dishes.build(days, None)["dishes"]["7"]["category"] == "main"


def served(date, *dishes):
    """A day serving (id, name, extra fields) tuples."""
    return {"date": date, "origin": "yemekhane", "meals": {},
            "dishes": {i: {"name": name, "category": "soup", **extra} for i, name, extra in dishes}}


def test_a_renumbered_dish_keeps_its_history_under_the_new_number():
    # Saray Çorba was served from 2019 under its archive key; the new site
    # (2026-10) calls it 1. Counting by id alone would call it new in 2026.
    days = {
        "2019-01-14": served("2019-01-14", ("legacy:corbalar/saray-corba", "Saray Çorba", {"kcal": 300})),
        "2026-09-02": served("2026-09-02", ("legacy:corbalar/saray-corba", "Saray Çorba", {})),
        "2026-12-09": served("2026-12-09", ("1", "SARAY  ÇORBA", {"url": "https://yemekhane.bogazici.edu.tr/x/1"})),
    }
    doc = dishes.build(days, None)
    assert doc["aliases"] == {"legacy:corbalar/saray-corba": "1"}
    assert set(doc["dishes"]) == {"1"}
    entry = doc["dishes"]["1"]
    assert (entry["first_served"], entry["last_served"], entry["times_served"]) == ("2019-01-14", "2026-12-09", 3)
    # The old kcal stays with the old key: the job must still read dish 1's own page.
    assert "kcal" not in entry
    assert entry["url"] == "https://yemekhane.bogazici.edu.tr/x/1"


def test_two_numbers_for_one_dish_on_one_day_count_as_one_serving():
    days = {
        "2026-11-03": served("2026-11-03", ("1019", "Kremalı Makarna", {}), ("1759", "Kremalı Makarna", {})),
        "2026-11-20": served("2026-11-20", ("1759", "Kremalı Makarna", {})),
    }
    doc = dishes.build(days, None)
    assert doc["aliases"] == {"1019": "1759"}  # listed under the number served last
    assert doc["dishes"]["1759"]["times_served"] == 2


def test_dishes_with_different_names_stay_apart():
    days = {"2026-11-03": served("2026-11-03", ("36", "Mercimek Çorba", {}), ("37", "Ezogelin Çorba", {}))}
    doc = dishes.build(days, None)
    assert doc["aliases"] == {}
    assert set(doc["dishes"]) == {"36", "37"}


def test_a_translation_kept_under_an_old_key_moves_to_the_current_one():
    days = {
        "2026-09-02": served("2026-09-02", ("legacy:corbalar/saray-corba", "Saray Çorba", {})),
        "2026-12-09": served("2026-12-09", ("1", "Saray Çorba", {})),
    }
    old = {"dishes": {"legacy:corbalar/saray-corba": {"name": "Saray Çorba", "name_en": "Palace soup"}}}
    assert dishes.build(days, old, groups={})["dishes"]["1"]["name_en"] == "Palace soup"


SARAY = {"saray çorba": {"tr": "Saray Çorbası", "en": "Saray Soup", "names": ["Saray Çorba"]}}


def test_the_groups_file_names_a_dish_by_any_of_its_spellings():
    # The cafeteria writes one dish several ways ("SARAY  ÇORBA"); the group
    # lists the spelling they share, and its names win over an older
    # translation, so a corrected entry reaches the app on the next run.
    days = {"2026-12-09": served("2026-12-09", ("1", "SARAY  ÇORBA", {}))}
    old = {"dishes": {"1": {"name": "Saray Çorba", "name_en": "Palace soup"}}}
    entry = dishes.build(days, old, groups=SARAY)["dishes"]["1"]
    # The menu's own spelling stays in "name": favorites and push tags are keyed by it.
    assert (entry["name"], entry["display_name"], entry["name_en"]) == ("SARAY  ÇORBA", "Saray Çorbası", "Saray Soup")


def test_a_dish_the_groups_do_not_name_keeps_its_old_translation_or_has_none():
    # A dish first served after the groups were written must not get a wrong
    # or empty English name: without one the app shows the display name.
    days = {"2026-12-09": served("2026-12-09", ("1", "Saray Çorba", {}), ("2000", "Zy.Turp Otu", {}))}
    old = {"dishes": {"1": {"name": "Saray Çorba", "name_en": "Palace soup"}}}
    mercimek = {"mercimek çorba": {"tr": "Mercimek Çorbası", "en": "Lentil Soup", "names": ["Mercimek Çorba"]}}
    doc = dishes.build(days, old, groups=mercimek)
    assert doc["dishes"]["1"]["name_en"] == "Palace soup"
    assert doc["dishes"]["1"]["display_name"] == "Saray Çorbası"  # tidied by the style rules
    assert "name_en" not in doc["dishes"]["2000"]
    assert doc["dishes"]["2000"]["display_name"] == "Zeytinyağlı Turp Otu"


@pytest.mark.parametrize("feeds", [{"": FEEDS[("2026-11", "")]}, TYPES], ids=["november", "december"])
def test_every_dish_in_the_fixture_feeds_has_an_english_name(feeds):
    # The file is meant to cover every dish served so far; the fixture feeds
    # are real months, so a dish missing here is one the app shows in Turkish.
    days, _ = menu.build_days({(2026, 12): feeds})
    doc = dishes.build(days, None)
    missing = [e["name"] for e in doc["dishes"].values() if "name_en" not in e]
    assert missing == []
    # The groups were written over every name served up to 2026-12-07, so
    # none of these is new to them: each shows its group's display name.
    assert doc["new_names"] == []


# One dish, many spellings. The cafeteria writes "Zy.Taze Fasulye" and "Zy.
# Taze Fasulye", "İç Pilav" and "İç Pilavı"; as two entries a dish showed
# twice in search, each with half its history, and was "new" on a day it had
# been served for years under the other spelling.


@pytest.mark.parametrize("v", KEYS["vectors"], ids=lambda v: v["name"])
def test_name_and_dish_keys_are_the_app_s(v):
    assert dishes.name_key(v["name"]) == v["nameKey"]
    assert dishes.spelling_key(v["name"]) == v["spellingKey"]
    assert dishes.dish_key(v["name"]) == v["dishKey"]
    # A favorite is stored as a name key, so folding it again must land on the same dish.
    assert dishes.dish_key(v["nameKey"]) == v["dishKey"]


@pytest.mark.parametrize("group", KEYS["sameDish"], ids=lambda g: g["dishKey"])
def test_spellings_of_one_dish_share_a_dish_key(group):
    assert {dishes.dish_key(n) for n in group["names"]} == {group["dishKey"]}


@pytest.mark.parametrize("pair", KEYS["differentDishes"], ids=" / ".join)
def test_different_dishes_keep_different_dish_keys(pair):
    a, b = pair
    assert dishes.dish_key(a) != dishes.dish_key(b)


def test_spellings_of_one_dish_are_one_entry_under_the_id_served_most():
    days = {
        "2019-04-24": served("2019-04-24", ("293", "Zy. Taze Fasulye", {})),
        "2019-05-18": served("2019-05-18", ("249", "Zy.Taze Fasulye", {})),
        "2025-01-06": served("2025-01-06", ("293", "Zy. Taze Fasulye", {})),
        "2026-12-08": served("2026-12-08", ("293", "Zy. Taze Fasulye", {"kcal": 203}),
                             ("249", "Zy.Taze Fasulye", {})),
        "2026-12-29": served("2026-12-29", ("293", "Zy. Taze Fasulye", {})),
        "2026-12-31": served("2026-12-31", ("249", "Zy.Taze Fasulye", {})),
    }
    doc = dishes.build(days, None)
    # 293 was on 4 days and 249 on 3: the id served most stays, though 249 was served last.
    assert set(doc["dishes"]) == {"293"}
    assert doc["aliases"] == {"249": "293"}
    entry = doc["dishes"]["293"]
    # Both spellings' days, a day with both counted once: the sheet's history is whole.
    assert (entry["first_served"], entry["last_served"], entry["times_served"]) == ("2019-04-24", "2026-12-31", 6)
    assert entry["name"] == "Zy. Taze Fasulye" and entry["kcal"] == 203
    assert entry["display_name"] == "Zeytinyağlı Taze Fasulye"
    assert entry["name_en"] == dishes.GROUPS["zeytinyağlı taze fasulye"]["en"]


def test_a_merged_dish_is_new_only_on_its_first_day_under_any_spelling():
    # The app's "Yeni" badge compares first_served with the day; İç Pilavı
    # first appeared in 2024, but İç Pilav had been served since 2019.
    days = {
        "2019-04-17": served("2019-04-17", ("1935", "İç Pilav", {})),
        "2019-05-01": served("2019-05-01", ("1935", "İç Pilav", {})),
        "2024-05-12": served("2024-05-12", ("49", "İç Pilavı", {})),
    }
    doc = dishes.build(days, None)
    assert doc["aliases"] == {"49": "1935"}
    assert doc["dishes"]["1935"]["first_served"] == "2019-04-17"


def test_a_university_number_is_the_id_even_when_an_archive_key_was_served_more():
    # Kış Çorbası was served 23 times under its archive key, Kış Çorba 8 times
    # as 1508. The entry's kcal, ingredients and url come from its id's own
    # page, and an archive key has none, so 1508 is the id.
    days = {f"2021-11-{d:02}": served(f"2021-11-{d:02}", ("legacy:corbalar/kis-corbasi", "Kış Çorbası", {})) for d in (1, 2, 3)}
    days["2026-12-13"] = served("2026-12-13", ("1508", "Kış Çorba", {"url": "https://yemekhane.bogazici.edu.tr/x/1508"}))
    doc = dishes.build(days, None)
    assert doc["aliases"] == {"legacy:corbalar/kis-corbasi": "1508"}
    entry = doc["dishes"]["1508"]
    assert entry["url"] == "https://yemekhane.bogazici.edu.tr/x/1508" and entry["times_served"] == 4


def test_a_translation_kept_under_a_merged_spelling_survives():
    days = {
        "2026-03-27": served("2026-03-27", ("1684", "Antep Çorbası", {})),
        "2026-12-09": served("2026-12-09", ("8", "Antep Çorba", {})),
        "2026-12-10": served("2026-12-10", ("8", "Antep Çorba", {})),
    }
    old = {"dishes": {"1684": {"name": "Antep Çorbası", "name_en": "Antep Soup"}}}
    doc = dishes.build(days, old, groups={})
    assert doc["dishes"]["8"]["name_en"] == "Antep Soup"


def test_the_published_keys_are_the_groups_where_a_spelling_is_not_its_own_group():
    # The app and the push job join spellings by these alone.
    doc = dishes.build({"2026-12-09": served("2026-12-09", ("1", "Saray Çorba", {}))}, None)
    assert doc["keys"] == {k: g for k, g in dishes.group_keys(dishes.GROUPS).items() if k != g}
    assert doc["keys"]["zeytinyağlı mantar yemeği"] == "zeytinyağlı mantar"
    assert doc["new_names"] == []


def test_a_new_spelling_joins_its_group_and_is_listed_for_the_next_judgment_pass():
    # A misspelling the groups have never seen is one dish with the group on
    # the menu at once, its history included; a name like nothing known is
    # a dish of its own with a tidied name. Both wait for a human in new_names.
    days = {
        "2026-12-01": served("2026-12-01", ("43", "Krutonlu Domates Çorba", {"kcal": 120})),
        "2026-12-02": served("2026-12-02", ("43", "Krutonlu Domates Çorba", {"kcal": 120})),
        "2026-12-08": served("2026-12-08", ("2001", "Krutonlu Domatez Çorba", {"kcal": 118}), ("2002", "Zy.Turp Otu", {})),
    }
    doc = dishes.build(days, None)
    assert doc["aliases"] == {"2001": "43"}
    assert doc["keys"]["krutonlu domatez çorba"] == "krutonlu domates çorba"
    entry = doc["dishes"]["43"]
    assert (entry["display_name"], entry["times_served"], entry["last_served"]) == ("Krutonlu Domates Çorbası", 3, "2026-12-08")
    assert doc["dishes"]["2002"]["display_name"] == "Zeytinyağlı Turp Otu"
    joined, own = doc["new_names"]
    assert joined == {"name": "Krutonlu Domatez Çorba", "id": "43", "decision": "join", "score": joined["score"],
                      "why": joined["why"], "candidate": {"key": "krutonlu domates çorba", "display_name": "Krutonlu Domates Çorbası"}}
    assert joined["score"] >= dishes.dish_match.THRESHOLDS["JOIN"] and "typo 1" in joined["why"]
    assert (own["name"], own["id"], own["decision"]) == ("Zy.Turp Otu", "2002", "own")
    assert list(validators()["dishes.schema.json"].iter_errors(doc)) == []
