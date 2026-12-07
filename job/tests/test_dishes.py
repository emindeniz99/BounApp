"""dishes.json: one entry per dish with its history and allergen hints.

Allergen hints are shown as "içerebilir, listeye göre": a missed keyword
hides an allergen from a student, and a false one teaches them to ignore
the hints, so both directions are tested on real ingredient wording.
"""

import pytest

from job import dishes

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
    entry = dishes.build(days, old)["dishes"]["420"]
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
