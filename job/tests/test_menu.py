"""A day file must say what the cafeteria serves, course by course.

October 26-31, 2026 exists both in the old Firestore data (scraped from the
old site) and in the new JSON feed, which makes it the ground truth for the
categories. The other fixtures are the feeds and trimmed dish pages as
served on 2026-12-07; see fakes.py.
"""

import datetime
import json
from collections import defaultdict

import pytest

from job import menu
from job.tests.fakes import FEEDS, PAGES, TODAY, TYPES, Site, fixture

OLD_FIELDS = {"corba": "soup", "anayemek": "main", "yardimciyemek": "side", "secmeli": "extra"}
OLD_MEALS = {"ogle": "lunch", "aksam": "dinner"}
# Two differences come from the source, not from the mapping: the university
# changed the 10-27 lunch sides after the old site published them, and the new
# site spells the 10-30 dessert "Triliçe" where the old one had "Trileçe".
SOURCE_CHANGED = {("2026-10-27", "ogle", "yardimciyemek"), ("2026-10-30", "ogle", "secmeli")}


def days_of(feeds):
    days, errors = menu.build_days({(2026, 12): feeds})
    assert errors == []
    return days


@pytest.fixture(scope="module")
def october():
    return days_of({"": FEEDS[("2026-10", "")]})


@pytest.fixture(scope="module")
def november():
    return days_of({"": FEEDS[("2026-11", "")]})


@pytest.fixture(scope="module")
def december():
    return days_of(TYPES)


def names(day, meal, variant, category=None):
    dishes = day["dishes"]
    return sorted(
        menu.norm(dishes[i]["name"])
        for i in day["meals"][meal][variant]
        if category is None or dishes[i]["category"] == category
    )


def test_categories_match_the_old_site_for_the_same_days(october):
    old = json.loads(fixture("old_site_2026-10-26_31.json"))
    compared = 0
    for date, meals in old.items():
        for meal, fields in meals.items():
            for field, expected in fields.items():
                if (date, meal, field) in SOURCE_CHANGED:
                    continue
                if field == "vejeteryan":
                    # The old site's one vegetarian dish is the vegan list's own main.
                    got = names(october[date], OLD_MEALS[meal], "vegan", "main")
                else:
                    got = names(october[date], OLD_MEALS[meal], "standard", OLD_FIELDS[field])
                assert got == sorted(map(menu.norm, expected)), (date, meal, field)
                compared += 1
    assert compared == 53


def test_meal_with_a_missing_dish_finds_sides_by_name(november):
    # The 11-09 dinner has six dishes; by position the drink would become a side.
    day = november["2026-11-09"]
    assert names(day, "dinner", "standard", "side") == ["şark pilavı"]
    assert names(day, "dinner", "standard", "extra") == ["mevsim salata", "meyve", "portakallı gazoz"]


def test_vegan_soup_is_a_soup_and_its_own_dish_the_main(november):
    # The 11-20 vegan lunch has its own soup before the vegan main.
    day = november["2026-11-20"]
    assert names(day, "lunch", "vegan", "soup") == ["antep çorba"]
    assert names(day, "lunch", "vegan", "main") == ["mantar tantuni"]


def test_second_soup_in_a_standard_meal_is_not_a_side(november):
    # 11-26 lunch lists "Bulgur Çorba" fourth, where a side would stand.
    assert names(november["2026-11-26"], "lunch", "standard", "soup") == ["bulgur çorba", "salçalı buğday çorbası"]


def test_package_and_breakfast_land_in_their_meals(december):
    day = december["2026-12-08"]
    assert set(day["meals"]) == {"lunch", "dinner"}  # breakfast was not published yet on 12-07
    lunch = [day["dishes"][i]["name"] for i in day["meals"]["lunch"]["package"]]
    assert lunch == ["İzmir Köfte", "Sade Pirinç Pilavı", "Soğuk Çay", "Kuruyemiş", "Meyveli Yoğurt"]
    assert [day["dishes"][i]["category"] for i in day["meals"]["lunch"]["package"]] == [
        "main",
        "side",
        "extra",
        "extra",
        "extra",
    ]
    breakfast = december["2026-12-06"]["meals"]["breakfast"]["standard"]
    assert [december["2026-12-06"]["dishes"][i]["name"] for i in breakfast][:3] == [
        "Yumurta",
        "Soslu Dilim Zeytin",
        "Siyah Zeytin",
    ]


def test_dish_id_and_url_come_from_the_universitys_link(december):
    dish = december["2026-12-08"]["dishes"]["420"]
    assert dish == {"name": "Mücver", "category": "main", "url": f"{menu.SITE}/tr/calendar/mucver/420"}
    # The feed's link is followed on the cafeteria host only.
    assert menu.dish_url("https://elsewhere.example/tr/calendar/mucver/420") == dish["url"]


def test_new_meal_label_is_reported_and_the_rest_still_builds():
    item = {**TYPES[""][0], "ogun": "Ara Öğün"}
    days, errors = menu.build_days({(2026, 12): {"": [item, TYPES[""][1]]}})
    assert errors == ["unknown meal 'Ara Öğün' in json_calendar type=''"]
    assert len(days) == 1


def test_a_dish_without_a_link_costs_its_own_day_and_is_reported():
    # It stopped the whole menu source: a new month with one such dish would
    # not have appeared at all.
    items = [{**x, "link": None} if x["start_date"].startswith("2026-12-07") else x for x in TYPES[""]]
    days, errors = menu.build_days({(2026, 12): {"": items}})
    assert sorted(days) == ["2026-12-05", "2026-12-06", "2026-12-08"]
    assert len(errors) == 1 and errors[0].startswith("2026-12-07: ")


def test_first_run_backfills_from_the_feeds_first_day():
    # The archive ends on 2026-10-25; an empty data branch must get every day since.
    assert menu.months_to_fetch(TODAY, {}) == [(2026, 10), (2026, 11), (2026, 12), (2027, 1)]
    known = {f"2026-{m}-{d:02d}": {} for m, last in (("10", 31), ("11", 30)) for d in range(1, last + 1)}
    assert menu.months_to_fetch(TODAY, known) == [(2026, 12), (2027, 1)]
    assert menu.months_to_fetch(TODAY.replace(month=12, day=31), known)[-1] == (2027, 1)


def test_a_failed_breakfast_feed_drops_the_whole_month():
    # Writing the month without it would strip breakfast from days that have it.
    site = Site(broken=[f"{menu.CALENDAR_URL}?type=1&date=2026-12"])
    feeds, errors = menu.fetch(site, [(2026, 11), (2026, 12)])
    assert list(feeds) == [(2026, 11)]
    assert errors[0].startswith("2026-12: OSError")


def test_an_answer_without_most_of_the_days_ahead_takes_none_of_them_back():
    # Half a feed is a broken answer, not twenty cancelled days. A month that
    # was not read says nothing about its days.
    days = {f"2027-01-{n:02d}" for n in range(1, 32)} | {"2027-02-01"}
    today = datetime.date(2027, 1, 4)

    def feeds(listed):
        return {(2027, 1): {"": [{"start_date": f"2027-01-{n:02d} 00:00:00"} for n in listed], "1": [], "2": []}}

    assert menu.withdrawn(feeds(range(1, 12)), days, today) == (
        [], ["20 of 28 coming days are not in json_calendar; kept them all"])
    assert menu.withdrawn(feeds(set(range(1, 32)) - {2, 15}), days, today) == (["2027-01-15"], [])


def test_zero_menu_days_is_an_error_not_a_quiet_success():
    feeds, _ = menu.fetch(Site(feeds={}), [(2026, 12), (2027, 1)])
    assert menu.regular_days(feeds, TODAY) == set()


def test_dish_page_gives_kcal_and_ingredients():
    assert menu.dish_details(PAGES["420"].decode(), "420") == {
        "kcal": 230,
        "ingredients": [
            "Kabak",
            "Karnabahar",
            "Brokoli",
            "Yoğurt",
            "Havuç",
            "Patates",
            "Un",
            "Sıvıyağ",
            "Tuz",
            "Dereotu",
            "Karabiber",
            "Pulbiber",
            "Maydanoz",
        ],
    }


def test_page_without_data_is_recorded_as_an_empty_list_so_it_is_not_fetched_again():
    # Drinks and fruit have no data; the page must not show "0 kcal" either.
    assert menu.dish_details(PAGES["384"].decode(), "384") == {"kcal": 90, "ingredients": []}
    assert menu.dish_details(PAGES["72"].decode(), "72") == {"ingredients": []}


def test_heading_and_portion_only_entries_are_not_ingredients():
    # Zy.Bamya's page starts its list with the "raw ingredients" heading, and
    # breakfast items such as Labne list only "20 g". Published as ingredients,
    # the heading would show as a food and "20 g" as the whole recipe.
    assert menu.ingredient_list("İçindeki Malzemeler ( Çiğ ); Bamya 120 gr; Tuz 2 gr") == ["Bamya 120 gr", "Tuz 2 gr"]
    assert menu.ingredient_list("İçindeki Malzemeleri: (Çiğ) Pirinç; Su") == ["Pirinç", "Su"]
    assert menu.ingredient_list("20 g") == []
    assert menu.ingredient_list("25 g;  ; 2 adet") == []
    assert menu.ingredient_list("Gravyer 25 g") == ["Gravyer 25 g"]


def test_unknown_id_is_not_mistaken_for_a_dish_without_data():
    # The site answers 200 with its calendar; recording that would hide a page it adds later.
    assert menu.dish_details(fixture("dish_unknown_id.html").decode(), "9999999") is None
    assert menu.dish_details(PAGES["420"].decode(), "401") is None


def test_changed_dish_layout_fails_instead_of_recording_empty_details():
    changed = PAGES["420"].decode().replace('<h2 class="title">', '<h1 class="name">')
    with pytest.raises(ValueError, match="layout changed"):
        menu.dish_details(changed, "420")


def test_known_dishes_are_not_fetched_and_todays_come_first(december):
    facts = {"420": {"kcal": 230}}
    todo = list(menu.missing_dishes(december, facts, TODAY))
    assert "420" not in todo
    today_ids = set(december["2026-12-07"]["dishes"])
    assert set(todo[: len(today_ids)]) == today_ids
    # Past days come after every later day, the latest first.
    assert todo[-1] in december["2026-12-05"]["dishes"]


def test_archive_days_are_never_a_reason_to_fetch():
    archive = {"2026-10-25": {"origin": "archive:yenibounappapiv1", "dishes": {"420": {"url": "https://x/420"}}}}
    assert menu.missing_dishes(archive, {}, TODAY) == {}


def test_one_run_fetches_at_most_max_pages_about_one_a_second(december, monkeypatch):
    monkeypatch.setattr(menu, "MAX_PAGES", 3)
    site, waits = Site(), []
    clock = iter([0.0, 0.25, 1.0, 2.5, 2.5]).__next__
    todo = menu.missing_dishes(december, {}, TODAY)
    _, fetched, _, error = menu.fetch_pages(site, todo, waits.append, clock)
    assert (len(site.dish_pages()), fetched, error) == (3, 3, None)
    assert waits == [0.75, 0.0]  # the second request waits out the second; the third came late anyway


def test_site_down_while_fetching_pages_stops_and_reports(december):
    def down(url):
        raise OSError("connection reset")

    facts, fetched, _, error = menu.fetch_pages(down, menu.missing_dishes(december, {}, TODAY), lambda s: None)
    assert (facts, fetched, type(error)) == ({}, 0, OSError)


def test_layout_change_on_every_page_is_reported(december):
    # If the site moves its canonical link, every page looks unknown; that must not pass quietly.
    todo = menu.missing_dishes(december, {}, TODAY)
    _, fetched, unknown, error = menu.fetch_pages(lambda url: fixture("dish_unknown_id.html"), todo, lambda s: None)
    assert fetched == unknown == min(len(todo), menu.MAX_PAGES)
    assert isinstance(error, ValueError)


def test_known_facts_take_the_latest_list_that_has_ingredients():
    days = {
        "2026-11-01": {"dishes": {"7": {"kcal": 500, "ingredients": ["Kıyma"]}}},
        "2026-11-02": {"dishes": {"7": {"kcal": 598, "ingredients": []}}},
    }
    assert menu.known_facts(days, None) == {"7": {"kcal": 598, "ingredients": ["Kıyma"]}}
    catalog = {"dishes": {"9": {"kcal": 100}}}
    assert menu.known_facts({}, catalog) == {"9": {"kcal": 100}}


def test_filling_facts_never_changes_an_existing_value():
    day = {"dishes": {"401": {"name": "Kol Böreği", "kcal": 999}}}
    filled = menu.with_facts(day, {"401": {"kcal": 362, "ingredients": ["Yufka"]}})
    assert filled["dishes"]["401"] == {"name": "Kol Böreği", "kcal": 999, "ingredients": ["Yufka"]}


def test_every_meal_list_keeps_the_sites_order(november):
    by_slot = defaultdict(list)
    for item in FEEDS[("2026-11", "")]:
        if item["start_date"][:10] == "2026-11-20":
            by_slot[menu.SLOTS[("", item["ogun"])]].append(menu.dish_id(item))
    day = november["2026-11-20"]
    assert {slot: day["meals"][slot[0]][slot[1]] for slot in by_slot} == dict(by_slot)
