"""job/dish_match.py: whether a name the dish groups do not list joins one.

A wrong join merges two dishes' histories and favorites; a missed one only
shows a dish twice until the next judgment pass. So the matcher joins on
clear evidence alone, and each threshold in THRESHOLDS is tested at its
edge: at it the decision is one way, just past it the other.
"""

import pytest

from job import dish_match
from job.dish_match import THRESHOLDS, Profile, match, name_score


def profile(category="main", ingredients=(), kcal=None, times=1):
    p = Profile()
    for _ in range(times):
        p.add({"category": category, "ingredients": list(ingredients), **({"kcal": kcal} if kcal else {})})
    return p


def groups(*entries):
    """{group key: ([member keys], Profile)} from (key, Profile) pairs."""
    return {k: ([k], p) for k, p in entries}


def with_(**changes):
    return {**THRESHOLDS, **changes}


# The name.


@pytest.mark.parametrize(
    ("new", "known", "how"),
    [
        ("mercimek çorbası", "mercimek çorba", "same stems"),  # possessive on the head
        ("kaşar peyniri", "kaşar peynir", "same stems"),  # on every noun, not only çorba/pilav
        ("biber kızartması", "biber kızartma", "same stems"),
        ("patlıcan kebabı", "patlıcan kebap", "same stems"),  # the softened consonant
        ("dere otlu poğaça", "dereotlu poğaça", "same stems"),  # split and joined compounds
        ("tavuksuyu çorba", "tavuk suyu çorba", "same stems"),
        ("z kereviz", "zeytinyağlı kereviz", "same stems"),  # "Z." and "Zt." are Zeytinyağlı
        ("çeşminigâr", "çeşminigar", "same stems"),  # a circumflex is not a typo
        ("piliç sote", "tavuk sote", "same stems"),  # piliç is tavuk on this menu
        ("frambuazlı cheesecake", "cheesecake frambuazlı", "reordered"),
        ("krotonlu domates çorba", "krutonlu domates çorba", "typo 1"),
    ],
)
def test_names_that_say_the_same_dish(new, known, how):
    score, got = name_score(new, known)
    assert got == how and score >= THRESHOLDS["JOIN"]


@pytest.mark.parametrize(
    ("new", "known", "reason"),
    [
        ("etli bezelye", "etsiz bezelye", "guard"),
        ("zeytinyağlı barbunya", "barbunya", "guard"),  # the cold olive-oil dish beside the hot one
        ("süzme mercimek çorba", "mercimek çorba", "guard"),
        ("arpa şehriyeli çorba", "arpa şehriye çorba", "qualifier"),  # with, not a typo
        ("gül böreği", "kol böreği", "short word"),  # two edits, but on a four-letter word
        ("mercimek çorba", "ezogelin çorba", "no match"),
        ("tavuk çorba", "tavuk suyu çorba", "no match"),  # one word more is another dish
    ],
)
def test_names_that_say_different_dishes(new, known, reason):
    score, how = name_score(new, known)
    assert score == 0 and how.startswith(reason)


def test_a_guard_in_parentheses_still_counts():
    assert name_score("patates ( kıymalı )", "patates")[0] == 0


def test_yemeği_alone_is_not_enough_to_join():
    # "Barbunya" and "Barbunya Yemeği" are two recipes on this menu; "Zy.
    # Mantar" and "Zy. Mantar Yemeği" one. The name cannot tell them apart.
    score, how = name_score("barbunya yemeği", "barbunya")
    assert score == THRESHOLDS["dish_word"] < THRESHOLDS["JOIN"] and "yemeği" in how


def test_one_edit_needs_TYPO1_MIN_letters():
    # "kabak"/"kabac": five letters, one edit.
    assert name_score("kabac", "kabak") == (THRESHOLDS["typo1"], "typo 1")
    assert name_score("kabac", "kabak", with_(TYPO1_MIN=6))[0] == 0
    assert name_score("kabac", "kabak", with_(TYPO1_MIN=5))[0] == THRESHOLDS["typo1"]


def test_two_edits_need_TYPO2_MIN_letters():
    # "vejetaryen mant" is 14 letters once spaces and the possessive go.
    assert name_score("vejetaryen mantı", "vejeteryan mantı") == (THRESHOLDS["typo2"], "typo 2")
    assert name_score("vejetaryen mantı", "vejeteryan mantı", with_(TYPO2_MIN=15))[0] == 0
    # Two edits on a shorter name are another word: "şnitzel"/"şinitsel".
    assert name_score("şnitzel", "şinitsel")[0] == 0


def test_a_word_is_compared_as_written_too():
    # Stemming "nektari" gives "nektar", two edits from "nektarin"; as written it is one.
    assert name_score("nektari", "nektarin") == (THRESHOLDS["typo1"], "typo 1")


# The data.


def test_the_name_alone_joins_at_JOIN_and_reviews_below():
    g = groups(("krutonlu domates çorba", profile("soup")))
    assert match("krotonlu domates çorba", profile("soup"), g)["decision"] == "join"
    assert match("krotonlu domates çorba", profile("soup"), g, with_(JOIN=0.86))["decision"] == "review"


def test_review_starts_at_REVIEW():
    g = groups(("vejeteryan mantı", profile()))
    assert match("vejetaryen mantı", profile(), g)["decision"] == "review"  # typo2 0.7
    assert match("vejetaryen mantı", profile(), g, with_(REVIEW=0.7))["decision"] == "review"
    got = match("vejetaryen mantı", profile(), g, with_(REVIEW=0.71))
    assert got["decision"] == "own" and got["group"] == "vejeteryan mantı"  # still shown as the nearest


def test_a_different_category_vetoes_the_join():
    # Fırın Patates is a side, Fırın Patates Yemeği a main.
    g = groups(("zeytinyağlı kabak", profile("side")))
    got = match("zeytinyağlı kabağı", profile("main"), g)
    assert got["decision"] == "review" and "category disagrees" in got["why"]
    assert match("zeytinyağlı kabağı", profile("side"), g)["decision"] == "join"


BEANS = ["Barbunya 80 gr", "Patates", "Havuç", "Domates Salçası", "Tuz", "Sıvıyağ"]


def test_ingredients_and_kcal_that_agree_lift_two_edits_to_a_join():
    # typo2 (0.7) + ingredients_agree_bonus (0.1) + kcal_close_bonus (0.05) = JOIN (0.85).
    g = groups(("vejeteryan mantı", profile(ingredients=BEANS, kcal=400)))
    got = match("vejetaryen mantı", profile(ingredients=BEANS, kcal=320), g)  # 320/400 = kcal_close
    assert got["decision"] == "join" and got["score"] == THRESHOLDS["JOIN"]
    # Just outside kcal_close: no bonus, so review.
    assert match("vejetaryen mantı", profile(ingredients=BEANS, kcal=319), g)["decision"] == "review"


def test_ingredient_overlap_at_its_edges():
    known = {"barbunya", "patates", "havuç", "salça"}
    g = groups(("vejeteryan mantı", profile(ingredients=known)))
    # Jaccard 2/4 = ingredients_agree: the bonus.
    half = match("vejetaryen mantı", profile(ingredients=["Barbunya", "Patates"]), g)
    assert half["score"] == pytest.approx(THRESHOLDS["typo2"] + THRESHOLDS["ingredients_agree_bonus"])
    # 1/5 = ingredients_differ: neither bonus nor veto.
    fifth = match("vejetaryen mantı", profile(ingredients=["Barbunya", "Pırasa"]), g)
    assert fifth["score"] == THRESHOLDS["typo2"] and "disagrees" not in fifth["why"]
    # Below it: a veto, so never a join, whatever the name says.
    g = groups(("krutonlu domates çorba", profile("soup", ["Domates", "Kruton", "Süt", "Un", "Tereyağı"])))
    low = match("krotonlu domates çorba", profile("soup", ["Mercimek", "Domates", "Soğan", "Havuç", "Pirinç"]), g)
    assert low["decision"] == "review" and "ingredients disagrees" in low["why"]


def test_kcal_far_apart_vetoes():
    g = groups(("krutonlu domates çorba", profile("soup", kcal=200)))
    assert match("krotonlu domates çorba", profile("soup", kcal=100), g)["decision"] == "join"  # 0.5 = kcal_far
    got = match("krotonlu domates çorba", profile("soup", kcal=99), g)
    assert got["decision"] == "review" and "kcal disagrees" in got["why"]


def test_missing_data_neither_helps_nor_hurts():
    g = groups(("krutonlu domates çorba", profile("soup", BEANS, 150)))
    assert match("krotonlu domates çorba", Profile(), g)["score"] == THRESHOLDS["typo1"]


def test_the_best_candidate_without_a_veto_wins():
    g = groups(("zeytinyağlı kabak", profile("side")), ("zeytinyağlı kabağı yemeği", profile("main")))
    got = match("zeytinyağlı kabak yemeği", profile("main"), g)
    assert got["group"] == "zeytinyağlı kabağı yemeği" and got["decision"] == "join"


def test_nothing_close_is_a_dish_of_its_own():
    got = match("turp otu", profile(), groups(("mercimek çorba", profile("soup"))))
    assert got == {"decision": "own", "group": None, "score": 0.0, "why": "no candidate"}


# The backtest.


def day(date, *names):
    return {"date": date, "meals": {}, "dishes": {str(i): {"name": n, "category": "soup"} for i, n in enumerate(names)}}


def test_the_backtest_holds_out_names_first_served_from_its_date():
    days = {
        "2025-01-01": day("2025-01-01", "Krutonlu Domates Çorba", "Mercimek Çorba"),
        "2026-01-02": day("2026-01-02", "Krotonlu Domates Çorba", "Ezogelin Çorba"),
    }
    keys = {"krotonlu domates çorba": "krutonlu domates çorba"}
    r = dish_match.backtest(days, "2026-01-01", keys)
    assert (r["held_out"], r["should_join"], r["joined"], r["joined_right"]) == (2, 1, 1, 1)
    assert (r["precision"], r["recall"]) == (1.0, 1.0)
    # Leave one out: each name against all the others; a group of one has nothing to join.
    r = dish_match.leave_one_out(days, keys)
    assert (r["held_out"], r["should_join"], r["joined_right"]) == (4, 2, 2)
