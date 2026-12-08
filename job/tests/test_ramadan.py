"""ramadan.json must carry the hours the cafeteria announced, and none it did not.

The app moves its serving line to these windows for a whole month. A wrong
window sends a student to a closed cafeteria at half past four in the
morning, which is worse than the usual hours with a link. So every Ramadan
hours announcement the site still listed on 2026-12-07 is a fixture
(6693 of 2024, 6713 of 2025, 6734 of 2026), trimmed like the others to its
<head> links and content block, and the parser must refuse what it does
not know.
"""

import datetime

import pytest

from job import announcements, ramadan
from job.files import validators
from job.tests.fakes import TODAY, fixture

IDS = ("6734", "6713", "6693")
PAGES = {i: fixture(f"announcement_{i}.html") for i in IDS}
# Not Ramadan hours: the kiosk's weekend take-away and Hisar's holiday closure.
OTHERS = [
    {"id": "6736", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/hisar-kampus-yemekhanesi/6736",
     "title": "Hisar Kampüs Yemekhanesi", "date": "2026-03-18", "body": "", "first_seen": "2026-12-07"},
    {"id": "6735", "url": "https://yemekhane.bogazici.edu.tr/tr/announcements/kiosk-bufede-ramazan-ayi-hafta-sonu-aksam-pak/6735",
     "title": "Kiosk Büfede Ramazan Ayı Hafta Sonu Akşam Paket Yemek Saatleri", "date": "2026-02-25", "body": "",
     "first_seen": "2026-12-07"},
]


def listed_announcement(i):
    """The announcements.json entry the job wrote for the page."""
    page = PAGES[i].decode()
    url = announcements.Page()
    url.feed(page)
    found = announcements.parse(page, i, url.canonical)
    return {"id": i, "url": url.canonical, **found, "first_seen": TODAY.isoformat()}


def listing(ids=IDS):
    items = [listed_announcement(i) for i in ids] + OTHERS
    items.sort(key=lambda a: (a["date"], int(a["id"])), reverse=True)
    return {"source": announcements.SITEMAP, "announcements": items}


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
    doc, errors = ramadan.document(site, listed or listing(), previous, sleep=lambda s: None)
    validators()["ramadan.schema.json"].validate(doc)
    return doc, errors


def read(i, page=None):
    return ramadan.read(page or PAGES[i].decode(), listed_announcement(i))


def test_2026_gives_its_two_windows_the_kiosk_and_where_sahur_is_taken_away():
    # "Sahur Servisi: 04:30 – 06:30", one line per window.
    assert read("6734") == {
        "hours": {"sahur": {"start": "04:30", "end": "06:30"}, "iftar": {"start": "16:45", "end": "19:45"}},
        "kiosk_closes": "22:00",
        # "akşam yemeği saatleri içerisinde yemekhanelerimizden; kiosk büfe
        # kapanış saatine kadar ise kiosk büfeden sahur yemeğinizi paket
        # olarak temin edebilirsiniz": a package picked up at dinner, not a menu of its own.
        "sahur_package": ["dinner", "kiosk"],
    }


@pytest.mark.parametrize(("i", "sahur_end", "iftar_end"), [("6713", "05:45", "19:45"), ("6693", "06:00", "20:00")])
def test_2024_and_2025_give_their_windows_under_headings_and_name_five_campuses(i, sahur_end, iftar_end):
    # A heading, then "Başlangıç: 04:00" and "Bitiş: ..." lines. Hisar,
    # which serves only lunch, is not among the campuses.
    found = read(i)
    assert found["hours"] == {"sahur": {"start": "04:00", "end": sahur_end}, "iftar": {"start": "16:45", "end": iftar_end}}
    assert found["campuses"] == ["Kuzey", "Güney", "Anadolu Hisarı", "Kandilli", "Kilyos"]
    assert "sahur_package" not in found  # their take-away sections are about iftar


def test_the_table_is_diyanets_and_reaches_past_2030():
    # Every Ramadan is 29 or 30 days, each starts 10 to 12 days earlier in
    # the year than the last, and the table must not run out before 2031.
    spans = [(datetime.date.fromisoformat(a), datetime.date.fromisoformat(b)) for a, b in ramadan.RAMADAN.values()]
    assert all((last - first).days + 1 in (29, 30) for first, last in spans)
    assert all(354 <= (b[0] - a[0]).days <= 355 for a, b in zip(spans, spans[1:], strict=False))
    assert spans[-1][1] >= datetime.date(2031, 1, 1)
    # Spot checks against Diyanet's lists: 2026's bayram was 20 March (6736
    # closed Hisar on 19-20 March), 2027's first fast is 8 February.
    assert ramadan.RAMADAN[1447] == ("2026-02-19", "2026-03-19")
    assert ramadan.RAMADAN[1448] == ("2027-02-08", "2027-03-08")
    assert ramadan.RAMADAN[1449] == ("2028-01-28", "2028-02-25")


@pytest.mark.parametrize(
    ("date", "first"),
    [
        ("2026-02-17", "2026-02-19"),  # 6734, two days ahead
        ("2026-03-19", "2026-02-19"),  # a correction on the last day still counts
        ("2029-12-30", "2030-01-05"),  # Ramadan 2030 may be announced in 2029
        ("2030-12-20", "2030-12-26"),  # and 2030 holds a second one
    ],
)
def test_an_announcement_belongs_to_the_ramadan_it_precedes(date, first):
    assert ramadan.ramadan_of(date)["first_day"] == first


@pytest.mark.parametrize("date", ["2026-03-20", "2026-12-07", "2031-11-01"])
def test_an_announcement_far_from_any_ramadan_belongs_to_none(date):
    with pytest.raises(ValueError, match="no Ramadan in the table"):
        ramadan.ramadan_of(date)


def page_2026(change):
    return change(PAGES["6734"].decode())


@pytest.mark.parametrize(
    ("change", "message"),
    [
        # A sentence the parser does not know could move a window.
        (lambda p: p.replace("Kiosk Büfe Kapanış Saati: 22:00", "Hafta sonu sahur servisi verilmeyecektir."), "a line of no known shape"),
        (lambda p: p.replace("Sahur Servisi: 04:30 – 06:30", "Sahur Servisi: 04:30"), "a line of no known shape"),
        (lambda p: p.replace("Sahur Servisi: 04:30 – 06:30<br />\n", ""), "no sahur window"),
        (lambda p: p.replace("Akşam ve İftar Servisi: 16:45 – 19:45", "Akşam ve İftar Servisi: 19:45 – 16:45"), "ends before it starts"),
        (lambda p: p.replace("Kiosk Büfe Kapanış Saati: 22:00", "Sahur Servisi: 03:30 – 04:30"), "two windows for sahur"),
        (lambda p: p.replace("<br />\nKiosk Büfe Kapanış Saati: 22:00", ""), "with no closing time"),
        (lambda p: p.replace("Sahur Servisi: 04:30", "Sahur Servisi: 24:30"), "not a time"),
    ],
)
def test_a_page_off_its_shape_gives_no_hours(change, message):
    with pytest.raises(ValueError, match=message):
        read("6734", page_2026(change))


def test_a_lunch_window_the_announcement_gives_is_read():
    page = page_2026(lambda p: p.replace("Kiosk Büfe Kapanış", "Öğle Yemeği Servisi: 12:00 – 14:00<br />\nKiosk Büfe Kapanış"))
    found = read("6734", page)
    assert found["hours"]["lunch"] == {"start": "12:00", "end": "14:00"}


@pytest.mark.parametrize(
    ("change", "message"),
    [
        # 2024's take-away list is skipped, but a time in it is not.
        (lambda p: p.replace("<li>DreamBu Study</li>", "<li>DreamBu Study 18:00</li>"), "a time or a service in the take-away section"),
        (lambda p: p.replace("<li>DreamBu Study</li>", "<li>Sahur servisi verilmeyecektir</li>"), "a time or a service in the take-away section"),
        (lambda p: p.replace("Kandilli ve Kilyos", "Kandilli ve Sarıtepe"), "a campus of no known name: sarıtepe"),
        (lambda p: p.replace("<li>Bitiş: 06:00</li>", ""), "sahur: no end after the heading"),
    ],
)
def test_a_2024_page_off_its_shape_gives_no_hours(change, message):
    with pytest.raises(ValueError, match=message):
        read("6693", change(PAGES["6693"].decode()))


def test_a_page_that_is_not_the_announcement_gives_no_hours():
    with pytest.raises(ValueError, match="is not announcement 6734"):
        ramadan.read(PAGES["6713"].decode(), listed_announcement("6734"))


def test_the_file_keeps_every_ramadan_newest_first_and_only_hours_announcements():
    site = Site()
    doc, errors = document(site)
    assert errors == []
    assert sorted(site.calls) == sorted(IDS)  # not the kiosk's or Hisar's
    assert [(a["id"], a["ramadan"]["first_day"], a["hours"]["sahur"]["start"]) for a in doc["announcements"]] == [
        ("6734", "2026-02-19", "04:30"),
        ("6713", "2025-03-01", "04:00"),
        ("6693", "2024-03-11", "04:00"),
    ]


def test_a_rerun_fetches_nothing_and_keeps_announcements_the_list_has_dropped():
    first, _ = document(Site())
    site = Site()
    again, errors = document(site, listing(("6734",)), first)
    assert site.calls == [] and errors == []
    assert again == first


def test_a_newest_announcement_without_hours_fails_the_source_and_is_read_again():
    # The app would show the usual hours all month: someone must look.
    pages = dict(PAGES, **{"6734": page_2026(lambda p: p.replace("Kiosk Büfe Kapanış Saati: 22:00", "Kiosk büfe 23:00'e kadar açık.")).encode()})
    doc, errors = document(Site(pages))
    assert [str(e) for e in errors] == [
        "Ramadan announcement 6734 gives no hours: a line of no known shape: \"Kiosk büfe 23:00'e kadar açık.\""
    ]
    entry = doc["announcements"][0]
    assert entry["id"] == "6734" and "hours" not in entry and entry["ramadan"]["first_day"] == "2026-02-19"
    site = Site()
    fixed, errors = document(site, previous=doc)
    assert site.calls == ["6734"] and errors == []
    assert "hours" in fixed["announcements"][0]


def test_an_older_announcement_without_hours_is_history_and_not_fetched_again():
    pages = dict(PAGES, **{"6693": PAGES["6693"].replace("Bitiş: 06:00".encode(), "Bitiş 06:00".encode())})
    first, errors = document(Site(pages))
    assert errors == []  # 2024 is not the Ramadan anyone plans for now
    site = Site()
    document(site, previous=first)
    assert site.calls == []


def test_a_page_that_fails_to_load_is_reported_left_out_and_read_next_time():
    doc, errors = document(Site(broken={"6734"}))
    assert [str(e) for e in errors] == [f"connection reset: {listed_announcement('6734')['url']}"]
    assert "6734" not in {a["id"] for a in doc["announcements"]}
    site = Site()
    again, errors = document(site, previous=doc)
    assert site.calls == ["6734"] and errors == []
    assert again == document(Site())[0]


def test_titles_name_ramadan_the_cafeteria_and_its_hours():
    titles = {
        "Ramazan Ayı Yemekhane Saatleri Hk.": True,
        "Ramazan Ayı Yemekhane ve Kiosk Büfe Hizmet Saatleri": True,
        "Kiosk Büfede Ramazan Ayı Hafta Sonu Akşam Paket Yemek Saatleri": False,
        "Hisar Kampüs Yemekhanesi": False,
        "Öğrenci Yemek Ücretlerinin Güncellenmesi": False,
    }
    items = [{"title": t} for t in titles]
    assert [a["title"] for a in ramadan.listed(items)] == [t for t, yes in titles.items() if yes]
