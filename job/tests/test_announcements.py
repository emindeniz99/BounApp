"""announcements.json must say what the cafeteria announced and when boun.app first saw it.

Fixtures, saved on 2026-12-07: the sitemap
https://yemekhane.bogazici.edu.tr/tr/site/announcements (60 URLs), and three
announcement pages trimmed to their <head> links and content block: 6742
(student prices), 6973 (staff and guest prices, a table) and 8981 (text and a
picture). announcement_8981_main_site.html is what the sitemap's own URL,
on bogazici.edu.tr, answers for 8981: the university's list.
"""

import datetime

import pytest

from job import announcements
from job.tests.fakes import ANNOUNCEMENTS, TODAY, announcement_sitemap, fixture

SITEMAP = fixture("announcements_sitemap_2026-12-07.xml")
URL = "https://yemekhane.bogazici.edu.tr/tr/announcements/ogrenci-yemek-ucretlerinin-guncellenmesi/6742"


def page(announcement_id):
    return ANNOUNCEMENTS[announcement_id].decode()


class Site:
    """The sitemap and pages; any id without a saved page gets 6742's page renumbered."""

    def __init__(self, sitemap=None, broken=()):
        self.sitemap = announcement_sitemap() if sitemap is None else sitemap
        self.broken = broken
        self.pages = []

    def __call__(self, url):
        if url == announcements.SITEMAP:
            return self.sitemap
        announcement_id = url.rsplit("/", 1)[1]
        self.pages.append(announcement_id)
        if announcement_id in self.broken:
            raise OSError(f"connection reset: {url}")
        return ANNOUNCEMENTS.get(announcement_id) or ANNOUNCEMENTS["6742"].replace(b"/6742", f"/{announcement_id}".encode())


def document(site, previous=None, today=TODAY):
    return announcements.document(site, previous, today, sleep=lambda s: None)


def test_sitemap_urls_are_read_on_the_cafeteria_site():
    # The sitemap names bogazici.edu.tr, which answers every one of these
    # URLs with the university's own announcement list.
    entries = announcements.sitemap(SITEMAP)
    assert len(entries) == 60
    assert entries[0] == (
        "8981",
        "https://yemekhane.bogazici.edu.tr/tr/announcements/guney-kampus-kiosk-bufe-paket-yemek-hizmeti/8981",
    )
    assert all(url.startswith("https://yemekhane.bogazici.edu.tr/tr/announcements/") for _, url in entries)


def test_the_sitemaps_host_answers_with_another_page_and_that_fails_loudly():
    # Reading the page anyway would store the list's heading, "Duyurular",
    # as the title of announcement 8981.
    main_site = fixture("announcement_8981_main_site.html").decode()
    with pytest.raises(ValueError, match="is not announcement 8981"):
        announcements.parse(main_site, "8981", "https://bogazici.edu.tr/tr/announcements/x/8981")


def test_a_price_announcement_keeps_the_published_lines():
    assert announcements.parse(page("6742"), "6742", URL) == {
        "title": "Öğrenci Yemek Ücretlerinin Güncellenmesi",
        "date": "2026-06-30",
        "body": "Öğrenci kahvaltı ve yemek fiyatları 01 Temmuz 2026 tarihi itibariyle geçerli olmak üzere "
        "aşağıdaki şekilde güncellenecektir.\nKahvaltı : 65,00₺\nÖğle Yemeği : 75,00₺\nAkşam Yemeği : 75,00₺",
    }


def test_html_in_a_body_becomes_plain_text():
    # The app and Telegram show the body as text: markup, a picture or an
    # entity left in it would be shown to the student as code.
    found = announcements.parse(page("8981"), "8981", URL)
    assert found["title"] == "Güney Kampüs Kiosk Büfe Paket Yemek Hizmeti"  # the site's trailing space dropped
    assert found["date"] == "2026-11-13"
    assert found["body"] == (
        "Üniversitemiz Güney Kampüsü’nde bulunan kiosk büfe hafta içi ve hafta sonu paket yemek hizmetine başlamıştır.\n"
        "Bilginize sunar, iyi günler dileriz."
    )
    html = page("6742").replace(
        "Kahvaltı                 : 65,00₺",
        "<strong>Kahvaltı</strong>&nbsp;: 65,00&#8378; <em>&amp;</em> <img src='x.jpg'/><br>çay<table><tr><td>a</td><td>b</td></tr></table>",
    )
    body = announcements.parse(html, "6742", URL)["body"]
    assert "Kahvaltı : 65,00₺ &\nçay\na b\n" in body
    assert "<" not in body and "&amp;" not in body and "img" not in body


def test_a_long_body_is_cut_at_a_word_and_marked():
    body = announcements.parse(page("6973"), "6973", URL.replace("6742", "6973"))["body"]
    assert len(body) <= announcements.BODY_CHARS
    assert body.endswith("yemek yiyenlerden…")


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda p: p.replace("Öğrenci Yemek Ücretlerinin Güncellenmesi</h2>", "</h2>"), "no title"),
        (lambda p: p.replace('<h2 class="title">', '<h3 class="heading">'), "no title"),
        (lambda p: p.replace('class="date-box"', 'class="when"'), "no date"),
        (lambda p: p.replace("30 Haziran 2026", "30/06/2026"), "unrecognised date"),
    ],
)
def test_a_page_without_a_parsable_title_or_date_fails_loudly(change, message):
    # An announcement without them cannot be shown or ordered; a changed
    # layout must show up as an error, not as blank cards.
    with pytest.raises(ValueError, match=message):
        announcements.parse(change(page("6742")), "6742", URL)


def test_first_seen_survives_a_rerun_and_known_pages_are_not_fetched_again():
    first, errors = document(Site(sitemap=announcement_sitemap(("6973", "6742"))))
    assert errors == []
    assert {a["id"]: a["first_seen"] for a in first["announcements"]} == {"6973": "2026-12-07", "6742": "2026-12-07"}

    later = TODAY + datetime.timedelta(days=3)
    site = Site()  # 8981 appears
    second, _ = document(site, first, later)
    assert site.pages == ["8981"]
    assert {a["id"]: a["first_seen"] for a in second["announcements"]} == {
        "8981": "2026-12-10",
        "6973": "2026-12-07",
        "6742": "2026-12-07",
    }
    assert [a["id"] for a in second["announcements"]] == ["8981", "6973", "6742"]  # newest first, by date


def test_the_newest_50_by_number_are_kept():
    # The sitemap appends four 2026 notices with old numbers (5325-5333) at
    # its end; the site's numbering, not the sitemap's order, says which are newest.
    site = Site(sitemap=SITEMAP)
    doc, errors = document(site)
    assert errors == []
    ids = sorted(int(a["id"]) for a in doc["announcements"])
    assert len(ids) == 50 == len(site.pages)
    assert ids[0] == 6690 and ids[-1] == 8981
    assert not {5325, 5329, 5330, 5333} & set(ids)


def test_a_failing_page_is_reported_left_out_and_read_on_the_next_run():
    doc, errors = document(Site(broken={"6973"}))
    assert [a["id"] for a in doc["announcements"]] == ["8981", "6742"]
    assert [str(e) for e in errors] == [
        "connection reset: https://yemekhane.bogazici.edu.tr/tr/announcements/personel-ve-misafir-yemek-ucretlerinin-guncel/6973"
    ]
    site = Site()
    again, errors = document(site, doc)
    assert site.pages == ["6973"] and errors == []
    assert [a["id"] for a in again["announcements"]] == ["8981", "6973", "6742"]


def test_a_list_of_half_the_known_ones_or_more_is_taken_as_it_is():
    # The site may take announcements down; only a sudden drop is a broken list.
    first, _ = document(Site(sitemap=announcement_sitemap(("6973", "6742"))))
    second, errors = document(Site(sitemap=announcement_sitemap(("6973",))), previous=first)
    assert errors == []
    assert [a["id"] for a in second["announcements"]] == ["6973"]


def test_nothing_readable_raises_instead_of_writing_an_empty_file():
    with pytest.raises(OSError, match="connection reset"):
        document(Site(broken=set(ANNOUNCEMENTS)))
    empty = b'<?xml version="1.0"?><urlset xmlns="https://www.sitemaps.org/schemas/sitemap/0.9"></urlset>'
    with pytest.raises(ValueError, match="no announcement URLs"):
        document(Site(sitemap=empty))


def test_prices_point_at_the_newest_price_update_for_each_audience():
    doc, _ = document(Site())
    assert doc["prices"] == {"student": "6742", "staff": "6973"}
    # Over the whole list, older updates and "Personel Yemek Ücretlerinin
    # Maaştan Kesilmesi" (how staff pay, not a price) lose to the newest update.
    titles = [
        ("6973", "Personel ve Misafir Yemek Ücretlerinin Güncellenmesi"),
        ("6742", "Öğrenci Yemek Ücretlerinin Güncellenmesi"),
        ("6730", "Öğrenci Yemek Ücretlerinin Güncellenmesi"),
        ("6695", "Personel Yemek Ücretlerinin Maaştan Kesilmesi Hk."),
    ]
    assert announcements.price_announcements([{"id": i, "title": t} for i, t in titles]) == {
        "student": "6742",
        "staff": "6973",
    }
    assert announcements.price_announcements([{"id": "6695", "title": titles[3][1]}]) == {}


def test_the_backlog_of_a_first_run_is_not_new():
    # On its first run the job sees years of announcements on one day; none
    # of them may reach the home screen or the Telegram channel as news.
    doc, _ = document(Site())
    assert not any(announcements.is_new(a, TODAY) for a in doc["announcements"])


def test_an_announcement_is_new_for_seven_days_from_when_it_was_first_seen():
    a = {"date": "2026-12-06", "first_seen": "2026-12-07"}
    assert announcements.is_new(a, datetime.date(2026, 12, 7))
    assert announcements.is_new(a, datetime.date(2026, 12, 13))
    assert not announcements.is_new(a, datetime.date(2026, 12, 14))
    # Seen a week late (the job was down) it still counts; older than that is backlog.
    assert announcements.is_new({"date": "2026-11-30", "first_seen": "2026-12-07"}, TODAY)
    assert not announcements.is_new({"date": "2026-11-29", "first_seen": "2026-12-07"}, TODAY)
