"""job/names.py and job/dish_groups.json: which names are one dish, and the name to show.

The groups are a judgment written once over every name served; these tests
keep the file consistent with itself and with the rules in code, so a later
edit cannot put one name in two dishes, join two names the file says are
different, or give two dishes the same Turkish name.
"""

import json

import pytest

from job import dish_match, names

DOC = json.loads(names.GROUPS_FILE.read_text(encoding="utf-8"))


def test_every_name_is_in_exactly_one_group():
    # load_groups and group_keys raise on a second group key or a name in two
    # groups; this is the same file read again, so a broken edit fails here.
    groups = names.load_groups(DOC)
    keys = names.group_keys(groups)
    assert len(keys) == sum(len(g["names"]) for g in DOC["groups"])
    assert all(keys[k] == k for k in groups)  # a group's first name is its key


def test_a_name_in_two_groups_is_refused():
    doc = {"groups": [{"tr": "A", "en": "A", "names": ["Zy. Bamya"]},
                      {"tr": "B", "en": "B", "names": ["Bamya", "Zy.Bamya"]}]}
    with pytest.raises(ValueError, match="in two groups"):
        names.group_keys(names.load_groups(doc))


def test_every_group_has_a_clean_turkish_and_english_name():
    for g in DOC["groups"]:
        for text in (g["tr"], g["en"]):
            assert text and text == text.strip() and "  " not in text, g
        # The style guide: no abbreviations, "+" written as "ve".
        assert not any(w in g["tr"].split() for w in ("Zy.", "Z.", "Zt.", "Zy", "+")), g["tr"]
        assert "+" not in g["tr"], g["tr"]


def test_two_dishes_never_share_a_turkish_name():
    # Two groups with one display name would look like one dish in search
    # and on the menu while keeping two histories.
    shown = [g["tr"] for g in DOC["groups"]]
    assert len(shown) == len(set(shown))


def shared_english(doc):
    """{English name: [Turkish names]} for every English name (case folded)
    that groups share without a "same_en" entry naming exactly them and why."""
    marked = {frozenset(s["groups"]) for s in doc.get("same_en", []) if s.get("why", "").strip()}
    by_en = {}
    for g in doc["groups"]:
        by_en.setdefault(g["en"].casefold(), []).append(g["tr"])
    return {en: trs for en, trs in by_en.items() if len(trs) > 1 and frozenset(trs) not in marked}


def test_two_dishes_share_an_english_name_only_where_the_file_says_why():
    # The same as for Turkish names, in the English app: "Rice Pilaf with
    # Vermicelli" for Melek Pilavı and Şehriyeli Pirinç Pilavı read as one
    # dish with two histories. Groups that are probably one dish, not yet
    # joined, may share one on purpose ("same_en").
    assert shared_english(DOC) == {}


def test_the_english_check_needs_a_reason_naming_exactly_the_groups_that_share():
    groups = [{"tr": "Melek Pilavı", "en": "Rice Pilaf"}, {"tr": "Şehriyeli Pilav", "en": "rice pilaf"},
              {"tr": "Pilav", "en": "Rice Pilaf"}]
    pair = ["Melek Pilavı", "Şehriyeli Pilav"]
    assert shared_english({"groups": groups[:2]}) == {"rice pilaf": pair}
    assert shared_english({"groups": groups[:2], "same_en": [{"groups": pair, "why": ""}]}) == {"rice pilaf": pair}
    assert shared_english({"groups": groups[:2], "same_en": [{"groups": pair, "why": "One dish."}]}) == {}
    # A third group with the name is not covered by the pair's reason.
    assert shared_english({"groups": groups, "same_en": [{"groups": pair, "why": "One dish."}]}) != {}


@pytest.mark.parametrize("entry", DOC["same_en"], ids=lambda s: " / ".join(s["groups"]))
def test_every_same_english_name_entry_still_names_groups_that_share_one(entry):
    # A stale entry (a group renamed, or given its own English name) would
    # excuse a clash nobody judged.
    en = {g["tr"]: g["en"] for g in DOC["groups"]}
    assert len(entry["groups"]) == len(set(entry["groups"])) >= 2
    assert all(t in en for t in entry["groups"]), entry
    assert len({en[t] for t in entry["groups"]}) == 1, entry
    assert entry["why"].strip()


def test_every_merge_the_name_rules_would_not_make_says_why():
    # A name job/dish_match.py would pair with another of its group by the
    # name alone (a possessive, a typo, "Yemeği") is a plain merge; any other
    # name joined a group by judgment, and the next pass must read why.
    unexplained = []
    for g in DOC["groups"]:
        ks = {names.spelling_key(n) for n in g["names"]}
        lone = [k for k in ks if not any(dish_match.name_score(k, o)[0] > 0 for o in ks - {k})]
        if len(ks) > 1 and lone and not g.get("why"):
            unexplained.append(g["tr"])
    assert unexplained == []


@pytest.mark.parametrize("pair", DOC["apart"], ids=lambda p: " / ".join(p["names"]))
def test_names_judged_apart_stay_different_dishes(pair):
    a, b = pair["names"]
    assert pair["why"]
    assert names.spelling_key(a) in names.KEYS and names.spelling_key(b) in names.KEYS
    assert names.dish_key(a) != names.dish_key(b)


def test_published_keys_override_the_file():
    # The catalog build adds the names dish_match joins; push.py and the app
    # read them from dishes.json "keys".
    assert names.dish_key("Zy.Turp Otu") == "zeytinyağlı turp otu"
    assert names.dish_key("Zy.Turp Otu", {"zeytinyağlı turp otu": "turp otu"}) == "turp otu"
    # Published keys replace the file's, they do not add to it: an older
    # dishes.json without a name leaves that name to its own spelling.
    assert names.dish_key("Zy. Mantar Yemeği", {}) == "zeytinyağlı mantar yemeği"


@pytest.mark.parametrize(
    ("raw", "shown"),
    [
        ("Zy.Taze Fasulye", "Zeytinyağlı Taze Fasulye"),
        ("ZT. BARBUNYA", "Zeytinyağlı Barbunya"),
        ("Mercimek Çorba", "Mercimek Çorbası"),
        ("Kaşar Peynir", "Kaşar Peyniri"),
        ("Biber Kızartma", "Biber Kızartması"),
        # No possessive after an adjective or a -li/-siz word.
        ("Yeşil Salata", "Yeşil Salata"),
        ("Etli Dolma", "Etli Dolma"),
        ("Şehriyeli Pilav", "Şehriyeli Pilav"),
        ("Şef'in Çorbası", "Şefin Çorbası"),
        ("Patates ( Kıymalı )", "Patates (Kıymalı)"),
        ("Tavuk Tantuni+Lavaş", "Tavuk Tantuni ve Lavaş"),
        ("Göbek+Tere/Roka/Kuzu Kulağı", "Göbek ve Tere, Roka ya da Kuzu Kulağı"),
        # Two dishes in one name are a choice.
        ("Bulgur Pilavı. Melek Pilavı", "Bulgur Pilavı ya da Melek Pilavı"),
        ("Et Döner - Kuzu İncik", "Et Döner ya da Kuzu İncik"),
        # Turkish capitals: "ıspanak", not "ispanak".
        ("ISPANAK GRATEN", "Ispanak Graten"),
    ],
)
def test_a_name_no_group_lists_is_tidied_by_the_style_guide(raw, shown):
    assert names.tidy(raw) == shown
