"""dishes.json: one entry per dish with its history and allergen hints.

Allergen hints are shown as "içerebilir, listeye göre": a missed keyword
hides an allergen from a student, and a false one teaches them to ignore
the hints, so both directions are tested on real ingredient wording.
"""

import pytest

from job import dishes, menu
from job.tests.fakes import FEEDS, TYPES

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
            ["soy", "nuts", "celery", "mustard", "sesame"],
        ),
        (["Yer Fıstığı"], ["peanuts"]),
        (["Tırnak Pide", "Bisküvi", "Kadayıf", "Galeta Unu"], ["gluten"]),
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
    ],
)
def test_words_that_only_look_like_a_keyword_give_no_hint(ingredients):
    assert dishes.allergens(ingredients) == []


def day(date, dish_id, **dish):
    return {"date": date, "origin": "yemekhane", "meals": {}, "dishes": {dish_id: {"name": "Mücver", **dish}}}


def test_catalog_keeps_history_and_the_latest_facts():
    days = {
        "2026-11-01": day("2026-11-01", "420", category="extra", kcal=200, ingredients=MUCVER),
        "2026-11-15": day("2026-11-15", "420", category="main", kcal=230, ingredients=[]),
        "2026-12-08": day("2026-12-08", "420", category="main", url="https://yemekhane.bogazici.edu.tr/x/420"),
    }
    old = {"dishes": {"420": {"name": "Mücver", "name_en": "Zucchini fritters", "category": "main"}}}
    entry = dishes.build(days, old, names_en={})["dishes"]["420"]
    assert entry == {
        "name": "Mücver",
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
    days = {"2026-12-08": day("2026-12-08", "72", category="extra", ingredients=[])}
    assert "allergens" not in dishes.build(days, None)["dishes"]["72"]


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
    assert dishes.build(days, old, names_en={})["dishes"]["1"]["name_en"] == "Palace soup"


def test_the_translation_file_names_a_dish_by_its_current_spelling():
    # The cafeteria writes one dish several ways ("SARAY  ÇORBA"); the file is
    # keyed by the form they share, and it wins over an older translation, so
    # a corrected entry reaches the app on the next run.
    days = {"2026-12-09": served("2026-12-09", ("1", "SARAY  ÇORBA", {}))}
    old = {"dishes": {"1": {"name": "Saray Çorba", "name_en": "Palace soup"}}}
    doc = dishes.build(days, old, names_en={"saray çorba": "Saray Soup"})
    assert doc["dishes"]["1"]["name_en"] == "Saray Soup"


def test_a_dish_the_file_does_not_name_keeps_its_old_translation_or_has_none():
    # A dish first served after the file was written must not get a wrong or
    # empty English name: without one the app shows the Turkish name.
    days = {"2026-12-09": served("2026-12-09", ("1", "Saray Çorba", {}), ("2000", "Yeni Çorba", {}))}
    old = {"dishes": {"1": {"name": "Saray Çorba", "name_en": "Palace soup"}}}
    doc = dishes.build(days, old, names_en={"mercimek çorba": "Lentil Soup"})
    assert doc["dishes"]["1"]["name_en"] == "Palace soup"
    assert "name_en" not in doc["dishes"]["2000"]


@pytest.mark.parametrize("feeds", [{"": FEEDS[("2026-11", "")]}, TYPES], ids=["november", "december"])
def test_every_dish_in_the_fixture_feeds_has_an_english_name(feeds):
    # The file is meant to cover every dish served so far; the fixture feeds
    # are real months, so a dish missing here is one the app shows in Turkish.
    days, _ = menu.build_days({(2026, 12): feeds})
    missing = [e["name"] for e in dishes.build(days, None)["dishes"].values() if "name_en" not in e]
    assert missing == []


def test_every_key_in_the_translation_file_is_a_name_key():
    # A key in any other form ("Mercimek Çorba", a double space, "I" lowered
    # to "i") never matches a dish, and its translation would silently go unused.
    bad = [k for k in dishes.NAMES_EN if dishes.name_key(k) != k or not k]
    assert bad == []
    assert all(v and v == v.strip() and "  " not in v for v in dishes.NAMES_EN.values())
