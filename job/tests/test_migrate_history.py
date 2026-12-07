"""Tests for job/migrate_history.py, the one-time move of the 2019-2026 archive to v2 files.

Most tests run the whole migration on a small backup in fixtures/backup/ that copies the real
shapes and the real oddities (bad ids, 'undefined', greetings, taxonomy links, messy SineBU ids).
Each test says which promise of the public archive it protects.

To check the real output as well:  V2_DATA=/home/user/v2-data python3 -m pytest job/tests
"""

import importlib.util
import json
import os
import shutil
from collections import Counter
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

JOB = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("migrate_history", JOB / "migrate_history.py")
mh = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mh)

BACKUP = Path(__file__).with_name("fixtures") / "backup"


@pytest.fixture(scope="module")
def run(tmp_path_factory):
    out = tmp_path_factory.mktemp("v2")
    stats = mh.migrate(BACKUP, out)
    return out, stats


def day(out, date):
    path = out / "days" / date[:4] / f"{date}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def cinema(out, month):
    path = out / "cinema" / f"{month}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def ids_by_name(d):
    return {dish["name"]: did for did, dish in d["dishes"].items()}


# ---------------------------------------------------------------- schema check, used for both trees


def validators():
    schemas = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((JOB / "schema").glob("*.json"))]
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in schemas)
    by_name = {s["$id"].rsplit("/", 1)[1]: s for s in schemas}
    return {
        kind: Draft202012Validator(by_name[f"{kind}.schema.json"], registry=registry, format_checker=FormatChecker())
        for kind in ("day", "cinema")
    }


def check_tree(root):
    """Every file valid against its schema, named after its own date, inside the migration's range,
    and free of URLs (the archive carries no link to a page or image of the old sites)."""
    v = validators()
    errors, counts = [], Counter()
    for path in sorted(root.glob("days/*/*.json")):
        text = path.read_text(encoding="utf-8")
        data = json.loads(text)
        errors += [f"{path.name}: {e.message}" for e in v["day"].iter_errors(data)]
        if path.name != f"{data['date']}.json" or path.parent.name != data["date"][:4] or data["date"] > mh.CUTOFF:
            errors.append(f"{path}: wrong place or date {data['date']}")
        if "://" in text:
            errors.append(f"{path}: holds a URL")
        counts["days"] += 1
    for path in sorted(root.glob("cinema/*.json")):
        text = path.read_text(encoding="utf-8")
        data = json.loads(text)
        errors += [f"{path.name}: {e.message}" for e in v["cinema"].iter_errors(data)]
        if path.name != f"{data['month']}.json" or any(
            not s["date"].startswith(data["month"]) or s["date"] > mh.CUTOFF for s in data["screenings"]
        ):
            errors.append(f"{path}: a screening outside its month or after the cutoff")
        if "://" in text:
            errors.append(f"{path}: holds a URL")
        counts["cinema"] += 1
    return errors, counts


def test_fixture_output_is_valid_v2(run):
    """The site and the API read these files blindly; anything off-schema breaks them."""
    out, _ = run
    errors, counts = check_tree(out)
    assert errors == []
    assert counts == {"days": 7, "cinema": 4}


@pytest.mark.skipif(not os.environ.get("V2_DATA"), reason="set V2_DATA to the generated archive to check it")
def test_generated_archive_is_valid_v2():
    """The same promise for the real archive the migration wrote."""
    errors, counts = check_tree(Path(os.environ["V2_DATA"]))
    assert errors[:20] == []
    assert counts["days"] > 2000
    assert counts["cinema"] > 20


# ---------------------------------------------------------------- menus: which source, which ids


def test_v1_wins_over_yemekocak_on_a_shared_date_and_the_difference_is_counted(run):
    """v1 is the structured copy with links and kcal; YemekOcak was derived from it. Where they
    disagree the archive must show v1, and the report must show that they disagreed."""
    out, stats = run
    d = day(out, "2020-03-02")
    assert d["origin"] == "archive:yenibounappapiv1"
    assert d["meals"]["lunch"]["standard"][1] == "legacy:ana-yemekler/et-doner"
    assert "İskender Kebap" not in ids_by_name(d)
    diffs = {x["date"]: x["diffs"] for x in stats["overlap"]["differences"]}
    assert diffs["2020-03-02"] == [{"slot": "lunch/standard/main", "v1": ["et döner"], "YemekOcak": ["iskender kebap"]}]


def test_yemekocak_fills_a_date_whose_v1_doc_has_no_dish(run):
    """A v1 doc holding only the weekday is not a menu; dropping YemekOcak's menu would open a false gap."""
    out, stats = run
    d = day(out, "2020-03-03")
    assert d["origin"] == "archive:YemekOcak"
    assert ids_by_name(d) == {"Tavuk Sote": "name:tavuk-sote"}
    assert stats["overlap"]["v1 doc without a dish, YemekOcak used"] == ["2020-03-03"]


def test_a_name_only_dish_reuses_the_most_served_legacy_id(run):
    """The same dish must have one id across 2019 and 2020+, or its history and stats split in two.
    'Pirinç Pilavı' has two old pages; the one served most (pirinc-pilavi-0) is the name's id."""
    out, _ = run
    ids = ids_by_name(day(out, "2019-01-02"))
    assert ids["Acem Köfte"] == "legacy:ana-yemekler/acem-kofte"
    assert ids["Pirinç Pilavı"] == "legacy:yardimci-yemekler/pirinc-pilavi-0"
    # v1 days keep the page they actually linked
    assert ids_by_name(day(out, "2020-03-02"))["Pirinç Pilavı"] == "legacy:yardimci-yemekler/pirinc-pilavi"


def test_a_taxonomy_link_is_not_an_id_and_gets_the_same_id_as_the_name(run):
    """/taxonomy/term/376 is a tag page of the old site, not the dish; Falafel of 2019 (name only)
    and Falafel of 2020 (taxonomy link) are one dish."""
    out, _ = run
    assert ids_by_name(day(out, "2020-03-01"))["Falafel"] == "name:falafel"
    assert ids_by_name(day(out, "2019-01-02"))["Falafel"] == "name:falafel"


def test_names_are_kept_as_written_and_slugged_turkish_aware(run):
    """Names are facts of the day: whitespace is tidied, nothing else ('Zy.' stays, 'â' stays)."""
    out, _ = run
    d = day(out, "2019-01-02")
    ids = ids_by_name(d)
    assert ids["Bulgur Pilavı"] == "name:bulgur-pilavi"
    assert ids["Zy.Orbit Fasulye"] == "name:zy-orbit-fasulye"
    assert ids["Çeşminigâr Çorba"] == "name:cesminigar-corba"


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("Çeşminigâr Çorba", "cesminigar-corba"),
        ("Ice Tea", "ice-tea"),
        ("Şef'in Köftesi", "sef-in-koftesi"),
        ("İzmir Köfte", "izmir-kofte"),
        ("Fırın Köfte + Patates", "firin-kofte-patates"),
    ],
)
def test_slug(name, expected):
    """Slugs must match the schema's id pattern [a-z0-9-] and treat dotted and dotless i alike."""
    assert mh.slug(name) == expected


def test_standard_variant_is_soup_main_sides_extras_and_the_vegetarian_dish_is_its_own_variant(run):
    """Pages show dishes in the order the cafeteria lists them; the old vegetarian alternative is a
    separate choice, not a fifth course."""
    out, _ = run
    d = day(out, "2019-01-02")
    names = {did: x["name"] for did, x in d["dishes"].items()}
    assert [names[i] for i in d["meals"]["lunch"]["standard"]] == [
        "Mercimek Çorba",
        "Acem Köfte",
        "Pirinç Pilavı",
        "Bulgur Pilavı",
        "Ayran",
        "Zy.Orbit Fasulye",
    ]
    assert [names[i] for i in d["meals"]["lunch"]["vegetarian"]] == ["Falafel"]
    assert d["dishes"]["name:falafel"]["category"] == "main"
    assert [d["dishes"][i]["category"] for i in d["meals"]["lunch"]["standard"]] == [
        "soup",
        "main",
        "side",
        "side",
        "extra",
        "extra",
    ]


# ---------------------------------------------------------------- menus: empty values and bad docs


def test_dash_empty_and_undefined_are_no_dish_and_an_empty_day_has_no_file(run):
    """A file must mean 'there was a menu'. '-', '' and the JavaScript leftover 'undefined' are not
    dishes; a meal without dishes is left out; a day without meals has no file, so gaps stay visible."""
    out, _ = run
    assert day(out, "2019-01-03") is None  # every field '-' or ''
    d = day(out, "2019-01-04")
    assert ids_by_name(d) == {"Etli Nohut": "name:etli-nohut"}  # the 'undefined' soup is gone
    assert list(day(out, "2019-01-02")["meals"]["dinner"]) == ["standard"]  # one soup, nothing else
    assert "dinner" not in day(out, "2020-03-01")  # v1 dinner held only an 'undefined' item
    assert "dinner" not in day(out, "2020-01-27")  # dinner fields were the integers 2..6


def test_yemekocak_fields_split_on_commas():
    """YemekOcak stores a list as one comma string; stray separators and spaces add no dish."""
    doc = {f"{p}{s}": "-" for p in ("ogle", "aks") for s in ("corba", "yemek", "alt", "pilav", "salata")}
    doc["oglepilav"] = " Pirinç Pilavı,,  Bulgur   Pilavı , - ,undefined"
    names = [x[3] for x in mh.yo_dishes(doc, Counter())]
    assert names == ["Pirinç Pilavı", "Bulgur Pilavı"]


@pytest.mark.parametrize("doc_id", ["2019-04-2", "2019-08-01.0", "2019-06-31", "2019-04-00", "infos", "2019-07-1"])
def test_bad_doc_ids_are_not_dates(doc_id):
    """Malformed ids are copies or placeholders; guessing their date could overwrite or invent a day."""
    assert not mh.is_date(doc_id)


def test_bad_ids_greetings_and_later_dates_never_produce_a_file(run):
    """Only real calendar dates up to the cutoff, with real dishes, become files."""
    out, stats = run
    files = sorted(p.stem for p in out.glob("days/*/*.json"))
    assert files == ["2019-01-02", "2019-01-04", "2020-01-27", "2020-03-01", "2020-03-02", "2020-03-03", "2020-03-04"]
    assert stats["non_date_ids"] == {
        "YemekOcak": ["2019-04-2", "2019-06-31", "2019-08-01.0"],
        "yenibounappapiv1": ["infos"],
    }
    assert stats["skipped"]["YemekOcak: holiday greeting in a dish field"] == 2  # 2019-06-01, lunch and dinner


def test_no_banner_text_url_or_catalog_image_reaches_the_archive(run):
    """ozlu-* held ads and notices, the catalog held stock-photo URLs: none of it is menu data."""
    out, _ = run
    text = "".join(p.read_text(encoding="utf-8") for p in out.rglob("*.json"))
    assert "BANNER-TEXT-NEVER-COPIED" not in text
    assert "://" not in text
    assert "undefined" not in text
    assert "Güncelleniyor" not in text


# ---------------------------------------------------------------- kcal and ingredients


@pytest.mark.parametrize(
    ("text", "kcal"),
    [
        ("187 kcal", 187),
        ("151 kcal - Pişmiş Porsiyon Gramajı ( 200 gr )", 151),
        ("167 kcal- Pişmiş Porsiyon Gramajı ( 2000 gr )", 167),  # a typo in the portion, not the kcal
        ("222.5 kcal -Pişmiş Porsiyon Gramajı  ( 120 gr )", 223),
        ("466,10 kcal", 466),
        ("459 ckal", 459),
        ("957 kcal  - Pişmiş Porsiyon Gramajı ( 125 gr )", None),  # 7.7 kcal per gram
        ("193 kcal  225kcal", None),
        ("229.6", None),
        ("1869,6", None),
        ("148 gr", None),
        ("Orbit Fasulye 150 gr, Domates 15 gr", None),
        ("3500 kcal", None),
        ("", None),
    ],
)
def test_parse_kcal(text, kcal):
    """kcal is shown and summed on a tray: a wrong number is worse than none. Only a number with
    its kcal unit counts; two numbers, a weight, a bare number or an impossible density do not."""
    assert mh.parse_kcal(text)[0] == kcal


def test_ingredients_drop_the_heading_and_entries_that_name_no_ingredient():
    """The ingredient list feeds the allergen hints; a heading or '1 gr' is noise there,
    while short real ingredients such as Un (flour) and Su (water) must stay."""
    items = [
        "İçindeki Malzemeler ( Çiğ )",
        "İçindeki Malzemeler: (Çiğ ) Pirinç 65 gr",
        "Un",
        "Su 30 gr",
        "1 gr",
        ".",
        "2 Adet",
        "demet",
        "05",
        " Tuz 1 gr ",
        "",
    ]
    assert mh.ingredient_list(items, Counter()) == ["Pirinç 65 gr", "Un", "Su 30 gr", "Tuz 1 gr"]


def test_the_catalog_fills_only_what_the_day_lacks(run):
    """A day's own figures are the source's facts for that day; the catalog only fills holes."""
    out, _ = run
    own = day(out, "2020-03-01")["dishes"]
    assert own["legacy:corbalar/mercimek-corba"]["kcal"] == 151  # its own, not the catalog's 160
    assert own["legacy:corbalar/mercimek-corba"]["ingredients"] == ["Kırmızı Mercimek 30 gr", "Tuz 1 gr"]
    assert own["legacy:ana-yemekler/acem-kofte"]["kcal"] == 320  # filled by link
    assert own["legacy:ana-yemekler/acem-kofte"]["ingredients"] == ["Dana Kıyma 80 gr"]
    assert own["name:falafel"]["kcal"] == 250  # filled through its taxonomy link
    assert own["legacy:secmeliler/ayran"]["kcal"] == 76
    half = day(out, "2020-03-02")["dishes"]["legacy:ana-yemekler/et-doner"]
    assert (half["kcal"], half["ingredients"]) == (661, ["Dana Eti 120 gr"])  # own kcal kept, ingredients filled
    filled = day(out, "2020-03-04")["dishes"]
    assert filled["legacy:corbalar/mercimek-corba"]["kcal"] == 160
    assert filled["legacy:corbalar/mercimek-corba"]["ingredients"] == ["Kırmızı Mercimek 30 gr", "Su 200 gr"]
    rice = filled["legacy:yardimci-yemekler/pirinc-pilavi-0"]
    assert (rice["kcal"], rice["ingredients"]) == (350, ["Pirinç 70 gr"])  # kcal filled, own ingredients kept
    by_name = day(out, "2019-01-02")["dishes"]["legacy:corbalar/mercimek-corba"]
    assert by_name["kcal"] == 160  # a 2019 name-only dish, filled by name


def test_an_impossible_kcal_stays_out_even_when_the_catalog_repeats_it(run):
    out, _ = run
    assert "kcal" not in day(out, "2020-03-01")["dishes"]["legacy:secmeliler/lokma-tatlisi"]


# ---------------------------------------------------------------- cinema


def test_a_day_and_month_id_gets_its_year_only_when_one_year_fits(run):
    """'2 Haziran ' has no year. Its films are shown 5 days later in June 2023 and in no other year,
    so it is 2023-06-02. '4 Haziran ' shares films with June 2022 and June 2023 and '9 Haziran '
    with nothing: guessing would publish screenings on the wrong date, so both are dropped."""
    out, stats = run
    june = cinema(out, "2023-06")["screenings"]
    assert [(s["date"], s.get("time"), s["title"]) for s in june if s["date"] == "2023-06-02"] == [
        ("2023-06-02", "16:15", "MON CRIME / SUÇ BENDE"),
        ("2023-06-02", "19:00", "BİR UMUT"),
        ("2023-06-02", "21:30", "THE INNOCENT / MASUM"),
    ]
    assert {s["date"] for s in june} == {"2023-06-02", "2023-06-07"}
    assert "UNKNOWN FILM" not in json.dumps(june)
    messy = {r["id"]: r for r in stats["cinema"]["messy ids"]}
    assert messy["4 Haziran "]["date"] is None
    assert messy["9 Haziran "]["date"] is None


def test_a_doc_dated_only_by_a_timestamp_never_duplicates_a_dated_doc(run):
    """Docs '0'..'4' are a shifted copy of dated docs; '5' has no date. Neither may add screenings."""
    out, stats = run
    assert [s["title"] for s in cinema(out, "2022-06")["screenings"]] == ["OTHER FILM"]
    assert stats["cinema"]["docs skipped"]["another doc already holds that date"] == 1
    assert stats["cinema"]["docs skipped"]["no date found"] == 3  # '5', '4 Haziran ', '9 Haziran '


def test_dashes_and_event_labels_are_no_screening(run):
    """BAYRAM, SPRING BREAK and PANEL in a film slot mean the cinema showed no film then."""
    out, stats = run
    assert cinema(out, "2023-04") is None
    assert stats["cinema"]["slots skipped"]["event label 'PANEL', not a film"] == 1


@pytest.mark.parametrize("label", ["BAYRAM", "SPRING BREAK", "Spring Break / Bayram", "PANEL", " - ", ""])
def test_event_label_slot_is_dropped(label):
    assert mh.slot_entries("2023-04-21", {"bir": {"13:30": label}, "iki": "-", "uc": "-", "dort": "-"}, Counter()) == []


def test_reviewed_slots_drop_a_name_and_strip_a_name_suffix(run):
    """The privacy audit found a person's name alone in one slot and after a title in another;
    the archive keeps the films only."""
    out, _ = run
    dec = [(s["date"], s["time"], s["title"]) for s in cinema(out, "2019-12")["screenings"]]
    assert dec == [
        ("2019-12-02", "16:15", "PARAZİT"),
        ("2019-12-02", "19:00", "KRALİÇE LEAR"),
        ("2019-12-02", "21:30", "ONUN ADI PETRUNYA"),
        ("2019-12-07", "19:00", "MONOS"),
        ("2019-12-07", "21:30", "PARAZİT"),
    ]
    assert "Lastname" not in (out / "cinema" / "2019-12.json").read_text(encoding="utf-8")


def test_titles_lose_the_runtime_and_keep_slot_order_without_a_time(run):
    """2019 docs give no times; slot order is the program's order. '(104)' without the apostrophe
    is a runtime too."""
    out, _ = run
    assert cinema(out, "2019-04")["screenings"] == [
        {"date": "2019-04-06", "title": "MIRAI", "minutes": 98},
        {"date": "2019-04-06", "title": "LORO", "minutes": 150},
        {"date": "2019-04-06", "title": "WOMAN AT WAR", "minutes": 104},
    ]


def test_cinema_after_the_cutoff_and_the_cati_restaurant_menus_are_not_migrated(run):
    out, stats = run
    assert sorted(p.stem for p in out.glob("cinema/*.json")) == ["2019-04", "2019-12", "2022-06", "2023-06"]
    assert stats["cinema"]["docs skipped"]["no sinebu doc (Çatı restaurant menu only)"] == 1


# ---------------------------------------------------------------- reruns


def test_a_rerun_writes_identical_bytes(run, tmp_path):
    """Past files are frozen in the data branch; a rerun must not produce a diff."""
    out, _ = run
    mh.migrate(BACKUP, tmp_path)
    first = {p.relative_to(out): p.read_bytes() for p in out.rglob("*.json")}
    second = {p.relative_to(tmp_path): p.read_bytes() for p in tmp_path.rglob("*.json")}
    assert first == second


def test_a_stray_file_in_the_output_stops_the_run(run, tmp_path):
    """A day file this run would not write is stale (or someone else's) and would be published."""
    out, _ = run
    shutil.copytree(out, tmp_path, dirs_exist_ok=True)
    (tmp_path / "days" / "2019" / "2019-01-03.json").write_text("{}", encoding="utf-8")
    with pytest.raises(SystemExit, match="not written by this run"):
        mh.migrate(BACKUP, tmp_path)
