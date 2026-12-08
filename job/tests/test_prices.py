"""prices.json must carry the numbers the cafeteria announced, and none it did not.

A wrong price shown as fact is worse than a link: a student plans their
budget on it. So every real price announcement the site still listed on
2026-12-07 is a fixture, trimmed like the others to its <head> links and
content block: the students' 6702, 6711, 6724, 6730, 6742 and the staff's
6703, 6712, 6732, 6973. Two of them (6703, 6712) must not give numbers.
"""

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
        point | {"amount": 25, "from": "2024-09-01"},
        point | {"amount": 45, "from": "2025-03-01"},
        point | {"amount": 15, "from": "2023-09-01"},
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
        assert p["source"] in ("news", "report")
        assert p["source"] != "news" or "published" in p  # an article's date, to find it again
    # Today every point predates the oldest announcement, so all of them reach
    # prices.json, oldest first, and the lunch line runs on into the announcements.
    doc, _ = document(Site())
    assert doc["earlier"] == sorted(prices.EARLIER, key=lambda p: p["from"])
    assert [(p["from"], p["amount"]) for p in doc["earlier"]] == [
        ("2018-08-08", 3.75), ("2020-02-19", 4.1), ("2022-09-01", 7.5), ("2023-09-01", 15),
    ]
