"""prices.json must carry the numbers the cafeteria announced, and none it did not.

A wrong price shown as fact is worse than a link: a student plans their
budget on it. So every real price announcement the site still listed on
2026-12-07 is a fixture, trimmed like the others to its <head> links and
content block: the students' 6702, 6711, 6724, 6730, 6742 and the staff's
6703, 6712, 6732, 6973. Two of them (6703, 6712) must not give numbers.
"""

import datetime

import jsonschema
import pytest

from job import announcements, prices
from job.files import validators
from job.tests.fakes import TODAY, fixture

STUDENT = ("6742", "6730", "6724", "6711", "6702")
STAFF = ("6973", "6732", "6712", "6703")
PAGES = {i: fixture(f"announcement_{i}.html") for i in STUDENT + STAFF}


def listed_announcement(i):
    """The announcements.json entry the job wrote for the page."""
    page = PAGES[i].decode()
    url = announcements.Page()
    url.feed(page)
    found = announcements.parse(page, i, url.canonical)
    return {"id": i, "url": url.canonical, **found, "first_seen": TODAY.isoformat()}


def listing(ids=STUDENT + STAFF):
    items = sorted((listed_announcement(i) for i in ids), key=lambda a: (a["date"], int(a["id"])), reverse=True)
    doc = {"source": announcements.SITEMAP, "announcements": items}
    if found := announcements.price_announcements(items):
        doc["prices"] = found
    return doc


class Site:
    def __init__(self, pages=PAGES, broken=()):
        self.pages, self.broken, self.calls = pages, broken, []

    def __call__(self, url):
        i = url.rsplit("/", 1)[1]
        self.calls.append(i)
        if i in self.broken:
            raise OSError(f"connection reset: {url}")
        return self.pages[i]


def document(site, listed=None, previous=None):
    doc, errors = prices.document(site, listed or listing(), previous, sleep=lambda s: None)
    validators()["prices.schema.json"].validate(doc)
    return doc, errors


def read(i, audience):
    return prices.read(PAGES[i].decode(), listed_announcement(i), audience)


def by_meal(update):
    return {p["meal"]: p["amount"] for p in update["prices"]}


@pytest.mark.parametrize(
    ("i", "start", "breakfast", "lunch"),
    [
        ("6742", "2026-07-01", 65, 75),
        ("6730", "2026-02-01", 50, 60),
        ("6724", "2025-09-05", 40, 50),
        ("6711", "2025-02-01", 30, 40),  # the site wrote "01 Subat 2025"
        ("6702", "2024-09-01", 20, 30),
    ],
)
def test_every_student_update_gives_its_three_meals_from_the_date_it_names(i, start, breakfast, lunch):
    # The date is the one the text says the prices apply from, not the day
    # it was posted: 6742 went up on 2026-06-30 for 2026-07-01.
    found = read(i, "student")
    assert found["from"] == start
    assert by_meal(found) == {"breakfast": breakfast, "lunch": lunch, "dinner": lunch}


def test_staff_prices_keep_each_row_of_the_table_as_the_university_labels_it():
    found = read("6973", "staff")
    assert found["from"] == "2026-10-15"  # a day before the announcement's own date
    assert found["prices"] == [
        {"group": "≤ 79,800 ₺", "amount": 90},
        {"group": "79,801 ₺ - 97,000 ₺", "amount": 115},
        {"group": "97,001 ₺ ve Üstü Maaş Alanlar", "amount": 145},
        {"group": "Yarı Zamanlı Akademik Personel", "amount": 145},
        {"group": "Sözleşmeli Büyük Ölçekli Bilgi İşlem Personeli", "amount": 145},
        {"group": "Sürekli İşçiler", "amount": 275},
        {"group": "İkinci Yemek ve Tabldot Misafir Ücreti", "amount": 350},
    ]
    # 6732 writes its price cell as "75,00₺", 6712 as "₺65,00"; both are one shape.
    assert read("6732", "staff")["prices"][-1] == {"group": "Misafir Kahvaltı", "amount": 150}


@pytest.mark.parametrize(
    ("i", "message"),
    [
        # 2024: "maaş aralığına göre 55 TL, 70 TL ve 85 TL", no band named.
        ("6703", "0 tables"),
        # 2025-02: a row reads "Sözleşmeli ... Personeli 105,00 ₺ | ₺105,00".
        ("6712", "an amount in a row's label"),
    ],
)
def test_a_real_staff_update_of_another_shape_gives_no_numbers(i, message):
    # Taking "55, 70, 85" in order as the three bands, or the price cell
    # over the label's number, would be a guess.
    with pytest.raises(ValueError, match=message):
        read(i, "staff")


def student_page(change):
    return change(PAGES["6742"].decode())


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda p: p.replace("Akşam Yemeği     : 75,00₺", "Akşam Yemeği : 75₺"), "a line of no known shape"),
        (lambda p: p.replace("Akşam Yemeği     : 75,00₺", ""), "not for all three meals"),
        (lambda p: p.replace("Akşam Yemeği     : 75,00₺", "Öğle Yemeği : 80,00₺"), "öğle yemeği twice"),
        (lambda p: p.replace("Akşam Yemeği     : 75,00₺", "Akşam Yemeği : 75,00₺</p><p>Misafir : 150,00₺"), "a line of no known shape"),
        (lambda p: p.replace("aşağıdaki şekilde", "aşağıdaki şekilde (15.07.2026 tarihinden itibaren)"), "2 dates"),
        (lambda p: p.replace("<p dir", "<table><tr><td>x</td></tr></table><p dir", 1), "a table"),
    ],
)
def test_a_student_page_off_its_shape_gives_no_numbers(change, message):
    with pytest.raises(ValueError, match=message):
        prices.read(student_page(change), listed_announcement("6742"), "student")


def test_a_page_that_is_not_the_announcement_gives_no_numbers():
    page = PAGES["6730"].decode()
    with pytest.raises(ValueError, match="is not announcement 6742"):
        prices.read(page, listed_announcement("6742"), "student")


def test_without_a_stated_date_the_prices_apply_from_the_announcement():
    page = student_page(lambda p: p.replace("01 Temmuz 2026 tarihi itibariyle geçerli olmak üzere ", ""))
    assert prices.read(page, listed_announcement("6742"), "student")["from"] == "2026-06-30"


def test_the_file_is_the_price_history_newest_first():
    doc, errors = document(Site())
    assert errors == []
    assert [(u["id"], u["audience"]) for u in doc["updates"]] == [
        ("6973", "staff"), ("6742", "student"), ("6732", "staff"), ("6730", "student"), ("6724", "student"),
        ("6712", "staff"), ("6711", "student"), ("6702", "student"), ("6703", "staff"),
    ]
    lunch = [(u["from"], by_meal(u)["lunch"]) for u in reversed(doc["updates"]) if u["audience"] == "student"]
    assert lunch == [("2024-09-01", 30), ("2025-02-01", 40), ("2025-09-05", 50), ("2026-02-01", 60), ("2026-07-01", 75)]
    # The two that do not parse keep their link and say why, with no numbers.
    unread = {u["id"]: u for u in doc["updates"] if "prices" not in u}
    assert set(unread) == {"6712", "6703"}
    assert unread["6703"]["url"].endswith("/6703") and "from" not in unread["6703"]


def test_a_rerun_fetches_nothing_and_keeps_updates_the_list_has_dropped():
    first, _ = document(Site())
    site = Site()
    # Older announcements leave announcements.json (it keeps 50); the history stays.
    again, errors = document(site, listing(("6973", "6742")), first)
    assert site.calls == [] and errors == []
    assert again == first


def test_an_older_update_without_prices_is_not_fetched_again():
    # 6703 and 6712 will never parse; reading them on every run would ask
    # the university's site for the same two pages twice a day.
    first, _ = document(Site())
    site = Site()
    document(site, listing(), first)
    assert site.calls == []


def test_a_newest_update_without_prices_fails_the_source_and_is_read_again():
    # Here 6712 is the newest staff update: the app would have no staff
    # prices, which someone must look at (job/health.py opens an issue).
    listed = listing(("6742", "6712"))
    doc, errors = document(Site(), listed)
    assert [str(e) for e in errors] == [
        "price announcement 6712 (staff) gives no prices: an amount in a row's label: "
        "'Sözleşmeli Büyük Ölçekli Bilgi İşlem Personeli 105,00 ₺'"
    ]
    site = Site()
    _, errors = document(site, listed, doc)
    assert site.calls == ["6712"] and len(errors) == 1


def test_a_page_that_fails_to_load_is_reported_left_out_and_read_next_time():
    doc, errors = document(Site(broken={"6742"}))
    assert [str(e) for e in errors] == [f"connection reset: {listed_announcement('6742')['url']}"]
    assert "6742" not in {u["id"] for u in doc["updates"]}
    site = Site()
    again, errors = document(site, listing(), doc)
    assert site.calls == ["6742"] and errors == []
    assert again == document(Site())[0]


def test_only_price_updates_are_read():
    # "Personel Yemek Ücretlerinin Maaştan Kesilmesi" (6695) is about how
    # staff pay, and a closure notice is not about prices at all.
    items = [
        {"id": "6695", "title": "Personel Yemek Ücretlerinin Maaştan Kesilmesi Hk."},
        {"id": "8981", "title": "Güney Kampüs Kiosk Büfe Paket Yemek Hizmeti"},
        {"id": "6742", "title": "Öğrenci Yemek Ücretlerinin Güncellenmesi"},
    ]
    assert [(audience, a["id"]) for audience, a in prices.updates(items)] == [("student", "6742")]


def test_a_point_picked_by_hand_never_stands_beside_or_over_an_announcement():
    # The announcements are the university's own record; a news article about
    # the same period may be wrong or late. 6702 (30 ₺ from 2024-09-01) is the
    # first lunch read, so a point on or after that date is dropped, not merged.
    point = {"meal": "lunch", "date_basis": "effective", "source": "news", "url": "https://example.org/a", "quote": "x"}
    curated = [
        point | {"as_written": "25 TL", "from": "2024-09-01"},
        point | {"as_written": "45 TL", "from": "2025-03-01"},
        point | {"as_written": "15 TL", "from": "2023-09-01"},
        # An approximate date says less than an announcement, never more.
        point | {"as_written": "28 TL", "from": "2024-10-01", "date_basis": "by"},
    ]
    doc, _ = prices.document(Site(), listing(), None, sleep=lambda s: None, curated=curated)
    assert [(p["from"], p["amount"]) for p in doc["earlier"]] == [("2023-09-01", 15)]
    lunch = [(u["from"], by_meal(u)["lunch"]) for u in doc["updates"] if u["audience"] == "student"]
    assert ("2024-09-01", 30) in lunch and ("2024-09-01", 25) not in lunch


def test_every_point_picked_by_hand_names_its_source_kind_and_links_it():
    # A reader must be able to open what a number rests on, and the app marks
    # a row by its source kind, so neither may be missing.
    for p in prices.EARLIER:
        assert p["url"].startswith("https://") and p["quote"].strip()
        assert p["source"] in ("news", "report", "guide", "blog", "archive")
        # An article's or a post's date, to find it again; an archived copy's URL carries its capture time.
        assert p["source"] in ("report", "archive") or "published" in p
        assert "amount" not in p  # worked out from as_written, never typed in twice
    # Today every point predates the oldest announcement, so all of them reach
    # prices.json, oldest first, and each meal's line runs on into the announcements.
    doc, _ = document(Site())
    assert [{k: v for k, v in p.items() if k not in ("amount", "approximate")} for p in doc["earlier"]] == sorted(
        prices.EARLIER, key=lambda p: (p["from"], p["meal"])
    )
    meal = lambda m: [(p["from"], p["amount"], p["source"]) for p in doc["earlier"] if p["meal"] == m]
    assert meal("lunch") == [
        ("2008-11-17", 4.5, "news"), ("2008-11-17", 2.25, "news"),  # Kilyos only, before and after the cut
        ("2015-09-19", 1.5, "blog"), ("2016-05-25", 1.5, "guide"), ("2016-11-18", 1.5, "news"),
        ("2017-08-31", 2.5, "news"),  # art-izan: the rise came in August 2017, no day given
        ("2017-09-01", 2.5, "news"),
        ("2018-08-08", 3.75, "news"), ("2020-02-19", 4.1, "news"), ("2022-09-01", 7.5, "news"), ("2023-09-01", 15, "report"),
        ("2024-05-22", 20, "archive"),  # the cafeteria page by May 2024; the 30 ₺ announcement starts 2024-09-01
    ]
    assert meal("breakfast") == [
        ("2016-11-18", 1, "news"), ("2017-09-01", 1.5, "report"), ("2018-08-08", 2.5, "news"),
        ("2020-02-19", 2.6, "news"), ("2022-09-01", 5, "news"), ("2023-09-01", 10, "report"), ("2024-05-22", 15, "archive"),
    ]


def test_breakfast_has_its_own_line_and_is_never_read_off_lunch():
    # Breakfast costs less than lunch and moved on its own (2,50 to 2,60 ₺ in
    # 2020 while lunch went 3,75 to 4,10), so a breakfast point must quote a
    # source that states the breakfast amount, never lunch's number.
    doc, _ = document(Site())
    lunch = {p["from"]: p["amount"] for p in doc["earlier"] if p["meal"] == "lunch" and not p.get("campus")}
    breakfast = [p for p in doc["earlier"] if p["meal"] == "breakfast"]
    assert breakfast
    for p in breakfast:
        assert "kahvaltı" in p["quote"].lower(), p["url"]
        assert p["amount"] < lunch[p["from"]], p  # every source dated so far prices breakfast below lunch


def test_lunch_and_dinner_cost_the_same_wherever_a_source_gives_both():
    # The app shows one line, "Öğle ve akşam", with lunch's numbers. That is
    # only true while every source that prices both meals gives them the same
    # amount: announcements, home page tables and the points picked by hand.
    doc, _ = document(Site())
    pairs = [by_meal(u) for u in doc["updates"] if u["audience"] == "student" and "prices" in u]
    pairs += [{p["meal"]: p["amount"] for p in t["prices"]} for t in (doc.get("site") or {}).get("student", [])]
    earlier = {}
    for p in doc["earlier"]:
        earlier.setdefault(p["from"], {}).setdefault(p["meal"], set()).add(p["amount"])
    pairs += [{m: a.pop() for m, a in meals.items() if len(a) == 1} for meals in earlier.values()]
    both = [p for p in pairs if "lunch" in p and "dinner" in p]
    assert len(both) >= 10  # five announcements and five dated earlier points
    assert all(p["lunch"] == p["dinner"] for p in both), [p for p in both if p["lunch"] != p["dinner"]]


def test_an_earlier_breakfast_point_never_overrides_a_breakfast_announcement():
    # 6702 gives breakfast 20 ₺ from 2024-09-01; a news point for the same day
    # or later is dropped, even though no lunch point stands in its way.
    point = {"meal": "breakfast", "date_basis": "effective", "source": "news", "url": "https://example.org/a", "quote": "kahvaltı", "published": "2024-08-20"}
    curated = [point | {"as_written": "25 TL", "from": "2024-09-01"}, point | {"as_written": "10 TL", "from": "2023-09-01"}]
    doc, _ = prices.document(Site(), listing(), None, sleep=lambda s: None, curated=curated)
    assert [(p["meal"], p["from"], p["amount"]) for p in doc["earlier"]] == [("breakfast", "2023-09-01", 10)]


def test_a_price_for_one_campus_or_of_no_named_meal_says_so():
    # bianet 2008 gives Kilyos's cafeteria price and says the main campus kept
    # its own, unnamed one; the meal is not named either. Shown as plain lunch
    # rows they would read as the price every student paid for lunch.
    doc, _ = document(Site())
    kilyos = [p for p in doc["earlier"] if p.get("campus")]
    assert [(p["as_written"], p["campus"], p["meal_named"], p.get("approximate")) for p in kilyos] == [
        ("4.5 YTL", "Kilyos", False, True),  # known to apply up to the meeting, since when unknown
        ("2.25 YTL", "Kilyos", False, None),  # decided at the meeting of 17 November 2008: a date of the change
    ]
    assert all("Kilyos" in p["quote"] for p in kilyos)
    check = validators()["prices.schema.json"]
    for broken in ({"campus": ""}, {"meal_named": True}, {"source": "forum"}):
        with pytest.raises(jsonschema.ValidationError):
            check.validate(doc | {"earlier": [kilyos[0] | broken]})


def test_a_point_whose_source_gives_no_date_of_the_change_is_marked_approximate():
    # The owner accepts a price known only to apply on some date, or in some
    # school year, as long as nobody reads the row's month as the month it
    # changed. So the basis travels with the point and approximate is set from
    # it, not typed by hand, and a school year always says which one.
    doc, _ = document(Site())
    by_from = {p["from"]: p for p in doc["earlier"]}
    shown = by_from["2016-11-18"]
    assert (shown["date_basis"], shown.get("approximate"), shown["as_written"]) == ("by", True, "1,5 TL")
    year = by_from["2017-09-01"]
    assert (year["date_basis"], year["period"], year.get("approximate")) == ("school_year", "2017-2018", True)
    assert year["period"].startswith(year["from"][:4])  # from only orders the rows inside its year
    for p in doc["earlier"]:
        assert ("approximate" in p) == (p["date_basis"] in ("by", "school_year"))


def test_a_school_year_without_its_period_or_a_flag_that_disagrees_with_the_basis_is_refused():
    # prices.json is an API: a consumer must not get a school-year point it
    # cannot place, nor an exact-looking date marked approximate by mistake.
    doc, _ = document(Site())
    check = validators()["prices.schema.json"]
    year = next(p for p in doc["earlier"] if p["date_basis"] == "school_year")
    exact = next(p for p in doc["earlier"] if p["date_basis"] == "effective")
    for broken in (
        {k: v for k, v in year.items() if k != "period"},
        {k: v for k, v in year.items() if k != "approximate"},
        exact | {"approximate": True},
        exact | {"period": "2022-2023"},
    ):
        with pytest.raises(jsonschema.ValidationError):
            check.validate(doc | {"earlier": [broken]})


@pytest.mark.parametrize(
    ("written", "on", "lira"),
    [
        # Before 2005 a meal cost hundreds of thousands of old lira: bianet,
        # 2002-03-28, on Ankara, ODTÜ and Hacettepe ("850 bin liradan 1 milyon
        # 250 bin liraya"). Copied as written, it would be a million times today's.
        ("850.000 lira", "2002-03-28", 0.85),
        ("1.250.000 TL", "2004-12-31", 1.25),
        # The new lira was YTL from 2005 to 2008, then TL again, one for one.
        ("2,25 YTL", "2008-11-18", 2.25),
        ("1,5 TL", "2016-11-18", 1.5),
        ("4.10 TL", "2020-02-19", 4.1),  # a dot before kuruş, as sol writes it
        ("15,00 ₺", "2023-09-01", 15),
    ],
)
def test_an_amount_as_written_becomes_lira_of_today(written, on, lira):
    assert prices.written_lira(written, on) == lira


def test_an_amount_of_no_known_shape_is_refused_not_guessed():
    for written in ("1 milyon lira", "on beş lira", "15", "3,750 TL"):
        with pytest.raises(ValueError):
            prices.written_lira(written, "2016-01-01")


# The home page's price box, as served on 2026-12-08: the student prices
# there (70, 85, 85 ₺) were in no announcement, so the app showed 75 ₺ for
# lunch while the cafeteria charged 85 ₺.
HOME = fixture("home_2026-12-08.html")
DAY = TODAY.replace(day=8)


def home(change=lambda p: p):
    return lambda url: change(HOME.decode()).encode()


def test_the_home_page_box_gives_both_tables_as_written():
    found = prices.tariff(HOME.decode())
    assert found["student"] == [{"meal": "breakfast", "amount": 70}, {"meal": "lunch", "amount": 85}, {"meal": "dinner", "amount": 85}]
    assert found["staff"] == [
        {"group": "≤ 79.800 ₺", "amount": 90},
        {"group": "79.801 ₺ - 97.000 ₺", "amount": 115},
        {"group": "97.001 ₺ ve Üstü Maaş Alanlar", "amount": 145},
        {"group": "Yarı Zamanlı Akademik Personel", "amount": 145},
        {"group": "Sözleşmeli Büyük Ölçekli Bilgi İşlem Personeli", "amount": 145},
        {"group": "Sürekli İşçi", "amount": 275},
        {"group": "İkinci Yemek ve Tabldot Misafir", "amount": 350},
    ]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda p: p.replace("<td>Akşam Yemeği</td>", "<td>Gece Yemeği</td>"), "no known meal"),
        (lambda p: p.replace("<td>Akşam Yemeği</td>", "<td>Öğle Yemeği</td>"), "Öğle Yemeği twice"),
        (lambda p: p.replace("85,00 ₺</strong></td>\n              </tr>\n                            <tr >\n                <td>Akşam",
                             "85 ₺</strong></td>\n              </tr>\n                            <tr >\n                <td>Akşam"), "a table row of no known shape"),
        (lambda p: p.replace('<td class="text-right"><strong class="v12-table-price ">70,00 ₺</strong></td>',
                             '<td>70,00 ₺</td><td>60,00 ₺</td>'), "a table row of no known shape"),
        (lambda p: p.replace("ÜCRET", "FİYAT", 1), "heading row"),
        (lambda p: p.replace("<h3 class=\"v12-box-title\"> Öğrenci", "<h3 class=\"v12-box-title\"> Lisansüstü Öğrenci"), "no known audience"),
        (lambda p: p.replace("<h3 class=\"v12-box-title\"> Personel", "<h3 class=\"v12-box-title\"> Öğrenci Kahvaltı ve Yemek Ücreti</h3><h3>Personel"), "two student tables"),
        (lambda p: p.replace("</section>", "<p>Misafir kahvaltı 150,00 ₺</p></section>"), "an amount outside the tables"),
        (lambda p: p.replace("v12-pricing-contact-section", "v12-pricing-section"), "0 price boxes"),
        (lambda p: p.replace("<body>", '<body><section class="v12-pricing-contact-section"></section>'), "2 price boxes"),
        (lambda p: p.replace("<td>Kahvaltı</td>", "<td><table><tr><td>Kahvaltı</td></tr></table></td>"), "a table inside a table"),
    ],
    ids=["unknown meal", "meal twice", "price without kuruş", "extra column", "heading row", "unknown audience",
         "two student tables", "loose amount", "no box", "two boxes", "nested table"],
)
def test_a_home_page_box_off_its_shape_gives_no_numbers(change, message):
    # The box is the cafeteria's current word, so a misread number would be
    # shown as today's price: any shape not seen on 2026-12-08 gives none.
    with pytest.raises(ValueError, match=message):
        prices.tariff(change(HOME.decode()))


def site(get, previous=None, day=DAY, stated=prices.STATED):
    found, errors = prices.site(get, previous, day, stated)
    if found:
        validators()["prices.schema.json"].validate({"source": announcements.SITEMAP, "updates": [], "site": found})
    return found, errors


def test_a_home_page_table_records_the_day_first_read_and_the_date_a_university_page_states():
    found, errors = site(home())
    assert errors == []
    assert found["url"] == "https://yemekhane.bogazici.edu.tr/tr"
    [student], [staff] = found["student"], found["staff"]
    assert student["first_seen"] == staff["first_seen"] == "2026-12-08"
    # The home page gives no date; the university's SDG page says "as of
    # 15.10.2026" for exactly these amounts, so the table carries that date
    # with its link. The staff table has no stated date: none was found.
    assert student["stated"]["from"] == "2026-10-15"
    assert student["stated"]["url"].startswith("https://kurumsalveri.bogazici.edu.tr/")
    assert "stated" not in staff


def test_a_later_run_with_the_same_table_changes_nothing():
    # first_seen is the day the job first read the table, never the day of
    # this run, so the file stays byte for byte the same while the table does.
    first, _ = site(home())
    for later in (1, 40):
        again, errors = site(home(), first, DAY + datetime.timedelta(days=later))
        assert errors == [] and again == first


def test_a_changed_table_is_added_in_front_and_the_old_one_kept():
    # The lunch history must still show 85 ₺ after the next rise: the old
    # table is the only record of it when no announcement carried it.
    first, _ = site(home())
    raised = home(lambda p: p.replace("85,00 ₺", "95,00 ₺"))
    later = DAY + datetime.timedelta(days=60)
    second, errors = site(raised, first, later)
    assert errors == []
    assert [(t["first_seen"], t["prices"][1]["amount"]) for t in second["student"]] == [("2027-02-06", 95), ("2026-12-08", 85)]
    assert second["student"][1] == first["student"][0]  # stated date included
    assert "stated" not in second["student"][0]  # 15.10.2026 was said of 70, 85, 85 only
    assert second["staff"] == first["staff"]  # its table did not change


def test_a_home_page_that_cannot_be_read_leaves_the_tables_as_they_were():
    first, _ = site(home())
    broken = home(lambda p: p.replace("<td>Akşam Yemeği</td>", "<td>Gece Yemeği</td>"))
    again, errors = site(broken, first, DAY + datetime.timedelta(days=1))
    assert again == first and "no known meal" in str(errors[0])
    # Before any table was read there is nothing to keep: no site at all, so
    # the app has only the announcements.
    found, errors = site(broken)
    assert found is None and "no known meal" in str(errors[0])


def test_a_stated_date_is_attached_only_to_the_amounts_it_was_said_of():
    stated = [{"audience": "student", "amounts": [70, 85, 85], "from": "2026-10-15", "url": "https://example.org/s", "quote": "x"},
              {"audience": "staff", "amounts": [70, 85, 85], "from": "2026-10-01", "url": "https://example.org/t", "quote": "y"}]
    found, _ = site(home(), stated=stated)
    assert found["student"][0]["stated"] == {"from": "2026-10-15", "url": "https://example.org/s", "quote": "x"}
    assert "stated" not in found["staff"][0]
    # A date dropped from the curated file leaves the table: none is kept by habit.
    again, _ = site(home(), found, stated=[])
    assert "stated" not in again["student"][0]


def test_reading_the_announcements_keeps_the_home_page_tables():
    first, _ = site(home())
    doc, _ = document(Site(), previous={"source": announcements.SITEMAP, "updates": [], "site": first})
    assert doc["site"] == first
