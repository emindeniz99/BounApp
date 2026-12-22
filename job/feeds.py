"""Feeds and downloads made from the published data at deploy time.

python -m job.feeds <dir>, where <dir> holds the published data (days/,
dishes.json, events.json, announcements.json, cinema/, films.json). It
writes into <dir>:

- menu.rss        RSS 2.0: lunch and dinner of every day in the latest two
                  months in the data, one item per day, in Turkish
- events.rss      RSS 2.0: the events of events.json, one item per event
- announcements.rss  RSS 2.0: the cafeteria announcements of
                  announcements.json, one item per announcement
- films.rss       RSS 2.0: SineBU films of the latest two months in the
                  data, one item per film of a month's program
- sinebu.ics      iCalendar: every SineBU screening in the data, for a
                  calendar app to subscribe to
- events.ics      iCalendar: the events of events.json, for a calendar app
                  to subscribe to
- csv/<year>.csv  one row per date, meal, variant and dish; UTF-8 with a BOM
                  so Excel shows Turkish letters
- academic/<YYYY-YYYY>.json  academic.json's entries of one academic year
                  (September to August, by end date), so the app loads a
                  year, not the history since 2014; academic/index.json
                  lists the years and their counts
- academic-all.ics  iCalendar: every entry of academic.json (academic.ics,
                  which the data job writes, holds the latest two years)

Dishes go by their display names from dishes.json ("Zeytinyağlı Taze
Fasulye" for the menu's "Zy.Taze Fasulye"), as the app and the Telegram
channel show them. The CSV keeps the menu's own name in "name", as it always
has, and adds the display name as its last column, so a spreadsheet that
reads the columns by position keeps working.

Like all.json (job/bundle.py) these repeat the data branch's files, so the
site deploy makes them and they are never committed. Nothing here reads the
clock: what a file holds follows from the data alone, so it stays right
however long ago the last deploy ran (GitHub Actions may not run for days),
and every item carries its own date for the reader to compare with today.
Standard library only: the deploy job installs nothing.
"""

import csv
import datetime
import email.utils
import html
import io
import json
import re
import sys
import xml.etree.ElementTree as ET
import zoneinfo
from pathlib import Path

from job import academic, telegram

ISTANBUL = zoneinfo.ZoneInfo("Europe/Istanbul")
SITE = "https://boun.app"
FEED_URL = f"{SITE}/api/v2/menu.rss"
# menu.rss and films.rss: the latest months in the data. The rest of the
# history is in the JSON files (all.json), so the feeds have no archive pages.
FEED_MONTHS = 2
MEAL_NAMES = {"lunch": "Öğle", "dinner": "Akşam"}
MONTHS = ("Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
          "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık")
WEEKDAYS = ("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")
MEAL_ORDER = ("breakfast", "lunch", "dinner")
VARIANT_ORDER = ("standard", "vegan", "vegetarian", "package")
# New columns go at the end: a spreadsheet may read them by position.
CSV_COLUMNS = ("date", "meal", "variant", "category", "name", "name_en", "kcal", "dish_id", "display_name")


def turkish_date(date, year=True):
    """'8 Aralık 2026 Salı' ('8 Aralık Salı' without the year), whatever the runner's locale."""
    return f"{date.day} {MONTHS[date.month - 1]}{f' {date.year}' if year else ''} {WEEKDAYS[date.weekday()]}"


def day_link(date):
    return f"{SITE}/menu/?date={date.isoformat()}"


def meal_groups(day, meal, catalog=None):
    """A meal as the Telegram channel writes it, without its heading: soups, mains
    (with the vegan menu's other main as 'Alternatif'), sides, extras. [] when the
    day has no standard menu for it. catalog: dishes.json, for the display names."""
    text = telegram.meal_text(day, meal, catalog)
    return text.split("\n")[1:] if text else []


def channel(title, link, description, feed_url):
    """An RSS 2.0 document's root and its channel, in Turkish, naming its own URL."""
    ET.register_namespace("atom", "http://www.w3.org/2005/Atom")
    root = ET.Element("rss", version="2.0")
    chan = ET.SubElement(root, "channel")
    for tag, text in (
        ("title", title),
        ("link", link),
        ("description", description),
        ("language", "tr"),
    ):
        ET.SubElement(chan, tag).text = text
    ET.SubElement(chan, "{http://www.w3.org/2005/Atom}link", href=feed_url, rel="self", type="application/rss+xml")
    return root, chan


def add_item(chan, title, link, guid, published, description="", permalink=True):
    """An item; published is an aware datetime, written as RFC 822 in its own offset."""
    item = ET.SubElement(chan, "item")
    ET.SubElement(item, "title").text = title
    ET.SubElement(item, "link").text = link
    ET.SubElement(item, "guid", isPermaLink="true" if permalink else "false").text = guid
    ET.SubElement(item, "pubDate").text = email.utils.format_datetime(published)
    if description:
        ET.SubElement(item, "description").text = description


# Text pasted into a site can carry control characters (Word's \x02). XML 1.0
# has no way to write them, and one makes a reader refuse the whole feed.
NOT_XML = re.compile("[^\t\n\r\x20-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]")


def document(root):
    ET.indent(root, space=" ")
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + NOT_XML.sub("", ET.tostring(root, encoding="unicode")) + "\n"


def latest_months(months):
    """The FEED_MONTHS latest of these YYYY-MM months."""
    return set(sorted(set(months))[-FEED_MONTHS:])


def rss(days, catalog=None):
    """The RSS document (str) for every day with a lunch or dinner in the latest
    FEED_MONTHS months in the data, newest first. The data, not the clock,
    sets the window: the published month runs ahead of today, and a reader
    shows each item under its own date. Dishes go by their display names in
    catalog (dishes.json), by the menu's own without it."""
    root, chan = channel(
        "boun.app yemek menüsü",
        f"{SITE}/menu/",
        "Boğaziçi Üniversitesi yemekhanesinin öğle ve akşam menüsü: yayımlanan son iki ayın her günü.",
        FEED_URL,
    )
    months = latest_months(iso[:7] for iso in days)
    for iso in sorted(days, reverse=True):
        if iso[:7] not in months:
            continue
        date = datetime.date.fromisoformat(iso)
        meals = [(MEAL_NAMES[m], groups) for m in MEAL_NAMES if (groups := meal_groups(days[iso], m, catalog))]
        if not meals:
            continue
        add_item(
            chan,
            turkish_date(date),
            day_link(date),
            day_link(date),
            datetime.datetime.combine(date, datetime.time(), ISTANBUL),
            "".join(f"<p><strong>{name}</strong><br>{'<br>'.join(html.escape(g) for g in groups)}</p>" for name, groups in meals),
        )
    return document(root)


def clock(moment):
    return moment.strftime("%H:%M")


def event_when(event):
    """'2 Aralık 2026 Çarşamba 19:30–21:30', or with the end's date when it ends on another day."""
    start = datetime.datetime.fromisoformat(event["start"])
    text = f"{turkish_date(start.date())} {clock(start)}"
    if "end" in event:
        end = datetime.datetime.fromisoformat(event["end"])
        text += f"–{clock(end)}" if end.date() == start.date() else f" – {turkish_date(end.date())} {clock(end)}"
    return text


def events_rss(doc):
    """events.json as RSS: one item per event, soonest first, linked to its
    official page. pubDate is the event's start: the calendar gives no date of
    publication, and a reader sorting by it lists the events in time order."""
    root, chan = channel(
        "boun.app etkinlikler",
        f"{SITE}/campus/",
        "Boğaziçi Üniversitesi etkinlik takviminden yaklaşan etkinlikler (takvim.bogazici.edu.tr).",
        f"{SITE}/api/v2/events.rss",
    )
    for event in doc["events"]:
        link = event["url"].get("tr") or event["url"]["en"]
        details = [event_when(event)] + ([event["place"]] if "place" in event else [])
        description = f"<p>{'<br>'.join(html.escape(d) for d in details)}</p>"
        if "tr" in event["title"] and "en" in event["title"]:
            description += f'<p lang="en">{html.escape(event["title"]["en"])}</p>'
        add_item(chan, event["title"].get("tr") or event["title"]["en"], link, link,
                 datetime.datetime.fromisoformat(event["start"]), description)
    return document(root)


def announcements_rss(doc):
    """announcements.json as RSS: one item per announcement, newest first, dated
    the day the cafeteria's site gives it. The text is the start the job keeps
    (at most 400 characters); the link opens the whole announcement."""
    root, chan = channel(
        "boun.app yemekhane duyuruları",
        doc["source"],
        "Boğaziçi Üniversitesi yemekhanesinin duyuruları (yemekhane.bogazici.edu.tr).",
        f"{SITE}/api/v2/announcements.rss",
    )
    for a in doc["announcements"]:
        body = "<br>".join(html.escape(line) for line in a["body"].split("\n"))
        add_item(chan, a["title"], a["url"], a["url"],
                 datetime.datetime.combine(datetime.date.fromisoformat(a["date"]), datetime.time(), ISTANBUL),
                 f"<p>{body}</p>" if body else "")
    return document(root)


def film_facts(film):
    """'Yönetmen: Reed Van Dyk · 2026 · 118 dk' from SineBU's own credits; '' without them."""
    credits = film.get("sinebu", {})
    minutes = credits.get("minutes") or film.get("tmdb", {}).get("minutes")
    parts = ([f"Yönetmen: {', '.join(credits['directors'])}"] if credits.get("directors") else []) + (
        [str(credits["year"])] if "year" in credits else []) + ([f"{minutes} dk"] if minutes else [])
    return " · ".join(parts)


def films_rss(months, films):
    """SineBU as RSS: one item per film of a month's program, newest first, with
    every screening of it that month. Per film rather than per screening: a
    month has about 70 screenings of 5 or 6 films, so a reader would get the
    same film a dozen times. The guid is the month and the title, which a new
    run does not change; pubDate is the film's first screening that month.
    The latest FEED_MONTHS months in the data are listed."""
    latest = latest_months(m["month"] for m in months)
    root, chan = channel(
        "boun.app SineBU programı",
        f"{SITE}/campus/",
        "Boğaziçi Üniversitesi'nde SineBU'nun gösterdiği filmler: ayın programındaki her film, gösterim gün ve saatleriyle.",
        f"{SITE}/api/v2/films.rss",
    )
    runs = {}
    for month in months:
        if month["month"] not in latest:
            continue
        for s in month["screenings"]:
            runs.setdefault((month["month"], s["title"]), []).append(s)
    shown = []
    for (month, title), screenings in runs.items():
        screenings.sort(key=lambda s: (s["date"], s.get("time", "")))
        start = screenings[0]
        opens = datetime.datetime.combine(datetime.date.fromisoformat(start["date"]),
                                          datetime.time.fromisoformat(start.get("time", "00:00")), ISTANBUL)
        shown.append((opens, month, title, screenings))
    for opens, month, title, screenings in sorted(shown, key=lambda r: (r[0], r[2]), reverse=True):
        film = films.get(title, {})
        overview = film.get("tmdb", {}).get("overview", {})
        times = [f"{turkish_date(datetime.date.fromisoformat(s['date']), year=False)}{' ' + s['time'] if 'time' in s else ''}"
                 for s in screenings]
        description = "".join((
            f"<p>{html.escape(facts)}</p>" if (facts := film_facts(film)) else "",
            f"<p>{html.escape(text)} (Özet: TMDB)</p>" if (text := overview.get("tr") or overview.get("en")) else "",
            f"<p><strong>Gösterimler</strong><br>{'<br>'.join(times)}</p>",
        ))
        add_item(chan, title, f"{SITE}/campus/", f"sinebu:{month}:{title}", opens, description, permalink=False)
    return document(root)


# sinebu.ics. SineBU's own address, from its "Ulaşım" and "İletişim" pages
# (sinebu.bogazici.edu.tr/tr/pages/ulasim/7976, read 2026-12-07). The program
# files name no hall; SineBU has had this one hall since it opened in 2015.
SINEBU_LOCATION = "SineBU, Boğaziçi Üniversitesi Sinema Salonu, Kuzey Kampüs İdari Bina Kat 1, 34342 Bebek/İstanbul"
# A screening's length when neither the program nor films.json gives the runtime.
DEFAULT_MINUTES = 120
# Turkey has kept UTC+3 all year since 2016-09-07, so the one fixed offset of
# academic.VTIMEZONE is right for every time on or after that day; an earlier
# one stops the run.
FIXED_OFFSET_SINCE = datetime.date(2016, 9, 7)
ASCII = str.maketrans("çğıöşüâîû", "cgiosuaiu")


def slug(title):
    """'KEFARET / ATONEMENT' -> 'kefaret-atonement'; the app's lib/calendar.ts makes the same."""
    return re.sub(r"[^0-9a-z]+", "-", academic.lower(title).translate(ASCII)).strip("-")


def screening_minutes(screening, film):
    """The program's runtime, else films.json's (SineBU's credits, then TMDB), else two hours."""
    return (screening.get("minutes") or film.get("sinebu", {}).get("minutes")
            or film.get("tmdb", {}).get("minutes") or DEFAULT_MINUTES)


def sinebu_ics(months, films):
    """Every screening as an iCalendar feed (str, CRLF line ends, folded lines).

    A screening with a time is an event at Istanbul time, as long as its
    runtime. The oldest programs (2019) give days without times: those become
    one all-day event per film and day, saying how many screenings it had.
    The UID is made of the date, the time and the title, which a new run does
    not change, so a calendar updates an event instead of adding it again.
    DTSTAMP is a constant, as in academic.ics: the file follows from the data.
    """
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//boun.app//SineBU//TR",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:SineBU",
        "X-WR-CALDESC:Boğaziçi Üniversitesi SineBU gösterimleri (boun.app)",
        "X-WR-TIMEZONE:Europe/Istanbul",
        "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
        "X-PUBLISHED-TTL:PT12H",
        *academic.VTIMEZONE,
    ]
    timed, untimed = [], {}
    for month in months:
        for s in month["screenings"]:
            date = datetime.date.fromisoformat(s["date"])
            if date < FIXED_OFFSET_SINCE:
                raise ValueError(f"{s['date']} {s['title']}: before {FIXED_OFFSET_SINCE}, when Istanbul's offset still changed")
            if "time" in s:
                timed.append(s)
            else:
                untimed.setdefault((s["date"], s["title"]), []).append(s)
    events = [(s["date"], s["time"], s["title"], [s]) for s in timed]
    events += [(date, "", title, group) for (date, title), group in untimed.items()]
    for date, time, title, group in sorted(events, key=lambda e: e[:3]):
        film = films.get(title, {})
        day = datetime.date.fromisoformat(date)
        details = [facts] if (facts := film_facts(film)) else []
        lines += ["BEGIN:VEVENT"]
        if time:
            start = datetime.datetime.combine(day, datetime.time.fromisoformat(time))
            end = start + datetime.timedelta(minutes=screening_minutes(group[0], film))
            lines += [
                f"UID:sinebu-{start:%Y%m%d-%H%M}-{slug(title)}@boun.app",
                f"DTSTAMP:{academic.DTSTAMP}",
                f"DTSTART;TZID=Europe/Istanbul:{start:%Y%m%dT%H%M%S}",
                f"DTEND;TZID=Europe/Istanbul:{end:%Y%m%dT%H%M%S}",
            ]
        else:
            details.insert(0, "Saati programda yok." if len(group) == 1 else f"{len(group)} gösterim; saatleri programda yok.")
            lines += [
                f"UID:sinebu-{day:%Y%m%d}-{slug(title)}@boun.app",
                f"DTSTAMP:{academic.DTSTAMP}",
                f"DTSTART;VALUE=DATE:{day:%Y%m%d}",
                f"DTEND;VALUE=DATE:{day + datetime.timedelta(days=1):%Y%m%d}",
                "TRANSP:TRANSPARENT",
            ]
        details.append(f"{SITE}/campus/")
        lines += [
            f"SUMMARY:{academic.text(f'SineBU: {title}')}",
            f"LOCATION:{academic.text(SINEBU_LOCATION)}",
            f"DESCRIPTION:{academic.text(chr(10).join(details))}",
            f"URL:{SITE}/campus/",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return "".join(academic.fold(line) + "\r\n" for line in lines)


# events.ics. The university's calendars (this one, the academic calendar and
# the cafeteria's) share one CMS, which stores a day-long entry as midnight
# (00:00, or 03:00 where it kept UTC midnight) to 23:59. Such an event is a
# date, not a time; any other time is the event's own.
ALL_DAY_STARTS = ("00:00", "03:00")


def event_uid(event):
    """etkinlik-<id>@boun.app, from the id that ends the event's official page
    (the Turkish one when there is one), so a new run or an edited title keeps
    the event; the page's path when it ends in no id."""
    link = event["url"].get("tr") or event["url"]["en"]
    m = re.search(r"/(\d+)/?$", link)
    key = m[1] if m else re.sub(r"[^0-9a-z]+", "-", link.split("/events/", 1)[-1].lower()).strip("-")
    return f"etkinlik-{key}@boun.app"


def event_all_day(event):
    """True when the data gives the event as whole days: it starts at midnight and ends at 23:59."""
    return event["start"][11:16] in ALL_DAY_STARTS and event.get("end", "")[11:16] == "23:59"


def events_ics(doc):
    """events.json as an iCalendar feed (str, CRLF line ends, folded lines), one
    event per entry at Istanbul time.

    A timed event runs from its start to its end; one without an end (the
    calendar gave an end before the start) is an event at its start time, as
    RFC 5545 reads a DTSTART with no DTEND. A day-long one (event_all_day) is
    an all-day event over its dates, DTEND the day after the last. The title,
    place and page are the calendar's own; the English title, where there is
    one, goes in the description. UIDs come from the official page (event_uid)
    and DTSTAMP is a constant, so the file follows from events.json alone.
    """
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//boun.app//Etkinlikler//TR",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Boğaziçi Etkinlikleri",
        "X-WR-CALDESC:Boğaziçi Üniversitesi etkinlik takviminden yaklaşan etkinlikler (boun.app)",
        "X-WR-TIMEZONE:Europe/Istanbul",
        "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
        "X-PUBLISHED-TTL:PT12H",
        *academic.VTIMEZONE,
    ]
    for event in doc["events"]:
        start = datetime.datetime.fromisoformat(event["start"])
        if start.date() < FIXED_OFFSET_SINCE:
            raise ValueError(f"{event['start']} {event_uid(event)}: before {FIXED_OFFSET_SINCE}, when Istanbul's offset still changed")
        end = datetime.datetime.fromisoformat(event["end"]) if "end" in event else None
        link = event["url"].get("tr") or event["url"]["en"]
        details = ([event["title"]["en"]] if "tr" in event["title"] and "en" in event["title"] else []) + [link]
        lines += ["BEGIN:VEVENT", f"UID:{event_uid(event)}", f"DTSTAMP:{academic.DTSTAMP}"]
        if event_all_day(event):
            lines += [
                f"DTSTART;VALUE=DATE:{start:%Y%m%d}",
                f"DTEND;VALUE=DATE:{end.date() + datetime.timedelta(days=1):%Y%m%d}",
                "TRANSP:TRANSPARENT",  # as academic.ics: a day-long entry does not fill the day
            ]
        else:
            lines.append(f"DTSTART;TZID=Europe/Istanbul:{start:%Y%m%dT%H%M%S}")
            if end:
                lines.append(f"DTEND;TZID=Europe/Istanbul:{end:%Y%m%dT%H%M%S}")
        lines.append(f"SUMMARY:{academic.text(event['title'].get('tr') or event['title']['en'])}")
        if "place" in event:
            lines.append(f"LOCATION:{academic.text(event['place'])}")
        lines += [f"DESCRIPTION:{academic.text(chr(10).join(details))}", f"URL:{link}", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "".join(academic.fold(line) + "\r\n" for line in lines)


def csv_rows(days, catalog):
    """Rows for every dish of every meal and variant, in date, meal, variant and menu order.
    dish_id is the dish's current id in dishes.json, so one dish counts as one id
    across the years; name is the name it had that day, as the day file has it;
    display_name is the name the app shows for the dish."""
    aliases, entries = catalog.get("aliases", {}), catalog["dishes"]
    for iso in sorted(days):
        day = days[iso]
        for meal in MEAL_ORDER:
            variants = day["meals"].get(meal) or {}
            for variant in VARIANT_ORDER:
                for dish_id in variants.get(variant) or []:
                    dish = day["dishes"][dish_id]
                    current = aliases.get(dish_id, dish_id)
                    yield (iso, meal, variant, dish["category"], dish["name"],
                           entries.get(current, {}).get("name_en", ""), dish.get("kcal", ""), current,
                           telegram.display_name(dish_id, dish, catalog))


def csv_files(days, catalog):
    """{year: bytes} of each year's CSV."""
    years = {}
    for row in csv_rows(days, catalog):
        years.setdefault(row[0][:4], []).append(row)
    out = {}
    for year, rows in years.items():
        buf = io.StringIO(newline="")
        writer = csv.writer(buf)  # RFC 4180: commas, CRLF, quotes where needed
        writer.writerow(CSV_COLUMNS)
        writer.writerows(rows)
        out[year] = buf.getvalue().encode("utf-8-sig")
    return out


def academic_files(doc):
    """{path: bytes} for academic/<YYYY-YYYY>.json, each shaped as academic.json, and academic/index.json."""
    years = {}
    for e in doc["events"]:  # academic.json is sorted, so each year's file is too
        years.setdefault(academic.academic_year(e), []).append(e)

    def compact(data):
        return json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8") + b"\n"

    files = {f"academic/{academic.year_name(y)}.json": compact({"source": doc["source"], "events": years[y]}) for y in sorted(years)}
    files["academic/index.json"] = compact({
        "source": doc["source"],
        "years": [{"year": academic.year_name(y), "events": len(years[y])} for y in sorted(years)],
    })
    return files


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main(root):
    root = Path(root)
    # First, so the app's academic year files never wait on the menu files below.
    missing = []
    try:
        doc = read(root / "academic.json")
    except FileNotFoundError:
        missing.append("academic/ and academic-all.ics (academic.json is missing)")
    else:
        files = academic_files(doc)
        (root / "academic").mkdir(exist_ok=True)
        for rel, data in files.items():
            (root / rel).write_bytes(data)
        text = academic.ics(doc["events"], f"{academic.CALENDAR_NAME} (tüm yıllar)")
        (root / "academic-all.ics").write_text(text, encoding="utf-8", newline="")
        print(f"academic: {len(files) - 1} year files, academic-all.ics: {text.count('BEGIN:VEVENT')} items")
    days = {p.stem: read(p) for p in sorted(root.glob("days/*/*-*-*.json"))}
    if not days:
        raise SystemExit(f"no day files under {root}/days")
    catalog = read(root / "dishes.json")
    (root / "menu.rss").write_text(rss(days, catalog), encoding="utf-8")
    files = csv_files(days, catalog)
    (root / "csv").mkdir(exist_ok=True)
    for year, data in files.items():
        (root / "csv" / f"{year}.csv").write_bytes(data)
    print(f"menu.rss, csv: {', '.join(sorted(files))} ({sum(len(d) for d in files.values()) // 1024} KB)")
    # Each of the other feeds needs its own file; one that is missing costs
    # that feed only, and the run still fails so the deploy shows a warning.
    for name, make in (
        ("events.rss", lambda: events_rss(read(root / "events.json"))),
        ("events.ics", lambda: events_ics(read(root / "events.json"))),
        ("announcements.rss", lambda: announcements_rss(read(root / "announcements.json"))),
        ("films.rss", lambda: films_rss([read(p) for p in sorted(root.glob("cinema/*.json"))],
                                        read(root / "films.json")["films"])),
        ("sinebu.ics", lambda: sinebu_ics([read(p) for p in sorted(root.glob("cinema/*.json"))],
                                          read(root / "films.json")["films"])),
    ):
        try:
            text = make()
        except FileNotFoundError as err:
            missing.append(f"{name} ({Path(err.filename).name} is missing)")
            continue
        # newline="" keeps the iCalendar file's CRLF line ends as they are
        (root / name).write_text(text, encoding="utf-8", newline="")
        print(f"{name}: {text.count('<item>') or text.count('BEGIN:VEVENT')} items")
    if missing:
        raise SystemExit(f"not made: {', '.join(missing)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
