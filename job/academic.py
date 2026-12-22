"""Academic dates: academic.json and academic.ics from the official calendar.

The calendar at https://akademiktakvim.bogazici.edu.tr/ loads its entries
from /tr/json?type=4&date=<YYYY-MM-DD>&last_date=<YYYY-MM-DD>. The answer is
a JSON list (served as text/html) of every entry that overlaps the range, so
a period that started before `date` is included. All-day entries carry the
time 03:00 to 23:59, and a few carry what look like edit times, so only the
date part is kept; where an entry has a real time, the title says it.

The calendar mixes student dates with office work: grade entry, reports to
the rector, committee meetings, files sent between offices, and the
admission of people who are not students yet. The category does not
separate them, so the title decides; see NOT_FOR_STUDENTS.

academic.json keeps every entry the job has written, past dates included,
by start date, so the app and calendar subscribers keep them and the data
branch holds the calendar's history. Each run merges what the source lists
now into the file by the entry's id (uid()) and drops nothing: a listed entry
takes the source's latest wording and dates, an entry the source no longer
lists stays as it was. first_seen is the day of the first run that found an
entry. The job asks for entries that end today or later, so an entry that
ended is simply no longer listed; one missing before its end was removed
from the calendar (or given a new id: then the old and the new entry both
stay), and gets gone_since, the day of the first run that missed it. A run
that finds the same dates leaves the file as it was. Entries brought in by
job/academic_backfill.py from the source's past ranges carry origin "import".

academic.ics carries the entries of the latest academic year in the file and
the year before it (feed_events), a removed one as cancelled: the whole
history since 2014 would be a feed of a megabyte for every subscriber. The
deploy (job/feeds.py) writes academic-all.ics with every entry, and one file
per academic year for the app.
"""

import datetime
import json
import re
import urllib.parse

CALENDAR = "https://akademiktakvim.bogazici.edu.tr/"
JSON_URL = "https://akademiktakvim.bogazici.edu.tr/tr/json"
CALENDAR_TYPE = 4  # the site's own hidden "calendar-type" field
# The longest gap between two entries since 2022 was 39 days; half a year
# always reaches the next entries.
WINDOW = datetime.timedelta(days=180)
# An answer that lacks this many of the coming dates, and more than half of
# them, is a broken answer, not that many dates cancelled: academic.ics would
# tell every subscriber they were. If the calendar was really renumbered, the
# source fails until someone looks (job/health.py opens an issue).
VANISHED = 5
# Matched against the lowercased title. Checked by hand against all 269
# entries from 2026-08 to 2027-09: it removes 111.
NOT_FOR_STUDENTS = re.compile(
    r"bildiril"  # reports to the rector or the registrar ("... bildirilmesi için son gün")
    r"|gönderilmesi"  # files sent between offices
    r"|öğretim eleman|öğretim üye"  # the instructor's side of consent, foreign staff
    r"|danışman\w* erişim"  # advisors' access closes a day after the students'
    r"|notu? girişi|not verme"  # grade entry by instructors
    r"|komisyon|üyk|yönetim kurul|birimler tarafından|enstitü müdürlüklerinin"  # boards and units
    r"|\baday|üniversiteye (?:çevrimiçi )?kayıt|yurt dışından öğrenci kabul"  # not students yet
)
# RFC 5545 requires DTSTAMP. A constant keeps the file byte-identical between
# runs; subscribed calendars re-read the whole feed, so nothing needs it to move.
DTSTAMP = "20261207T000000Z"
# Istanbul's zone for every boun.app calendar (this one, and sinebu.ics and
# events.ics from job/feeds.py). Turkey has kept UTC+3 all year since
# 2016-09-07, so one fixed offset is right for any time on or after that day.
VTIMEZONE = (
    "BEGIN:VTIMEZONE",
    "TZID:Europe/Istanbul",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0300",
    "TZOFFSETTO:+0300",
    "TZNAME:+03",
    "END:STANDARD",
    "END:VTIMEZONE",
)


def lower(text):
    return text.replace("İ", "i").replace("I", "ı").lower()


def fetch(get, today, last=None):
    """The source's items that overlap today to last (WINDOW from today unless given)."""
    query = urllib.parse.urlencode({"type": CALENDAR_TYPE, "date": today, "last_date": last or today + WINDOW})
    items = json.loads(get(f"{JSON_URL}?{query}"))
    if not isinstance(items, list):
        raise ValueError(f"{JSON_URL} returned {type(items).__name__}, expected a list")
    return items


def event(item):
    e = {
        "title": " ".join(item["adi"].split()),  # the official wording, without stray spaces
        "start": item["start_date"][:10],
        "end": item["end_date"][:10],
    }
    if item.get("kategoriadi"):
        e["category"] = item["kategoriadi"]
    if item.get("link"):
        e["url"] = item["link"]
    return e


def for_students(items):
    """The source's items as entries, office work left out."""
    return [event(x) for x in items if not NOT_FOR_STUDENTS.search(lower(x["adi"]))]


def merge(kept, listed, day, origin=None):
    """kept with listed merged in by uid(); nothing is dropped.

    A listed entry takes the source's wording and dates and keeps its
    first_seen and origin; a new one gets first_seen day (and origin, if
    given). A listed entry is in the calendar, so it loses any gone_since.
    """
    merged = {uid(e): e for e in kept}
    for e in listed:
        if old := merged.get(uid(e)):
            e = {**e, **{k: old[k] for k in ("first_seen", "origin") if k in old}}
        else:
            e = {**e, "first_seen": day.isoformat(), **({"origin": origin} if origin else {})}
        merged[uid(e)] = e
    return sorted(merged.values(), key=lambda e: (e["start"], e["end"], e["title"], e.get("url", "")))


def mark_gone(events, listed, today):
    """events, with gone_since today on each entry that has not ended and is not listed."""
    ids = {uid(e) for e in listed}
    return [
        {**e, "gone_since": today.isoformat()} if e["end"] >= today.isoformat() and uid(e) not in ids and "gone_since" not in e else e
        for e in events
    ]


def document(items, old, today, confirmed=None):
    """academic.json: the entries of old (the file as the last run left it, or
    None) with the entries the source lists today merged in.

    confirmed is the day of the run that last wrote old: the first_seen of an
    entry in a file from before first_seen was recorded.
    """
    listed = for_students(items)
    if not listed:
        # The calendar always has something within WINDOW; an empty answer
        # means the endpoint changed, and the files would go quiet.
        raise RuntimeError(f"no academic calendar entries from {today} in {JSON_URL}")
    day = (confirmed or today).isoformat()
    kept = [{"first_seen": day, **e} for e in old["events"]] if old else []
    ids = {uid(e) for e in listed}
    coming = [e for e in kept if e["end"] >= today.isoformat() and "gone_since" not in e]
    vanished = sum(uid(e) not in ids for e in coming)
    if vanished >= VANISHED and vanished * 2 > len(coming):
        raise RuntimeError(f"{vanished} of {len(coming)} coming dates are not in the answer of {JSON_URL}; kept them all")
    return {"source": CALENDAR, "events": mark_gone(merge(kept, listed, today), listed, today)}


def text(value):
    """An RFC 5545 TEXT value."""
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def fold(line):
    """Split a content line into lines of at most 75 octets, never inside a UTF-8 character.

    Control characters go first, a line break above all: one inside a link or a
    category of the source would end the line and start a property of its own."""
    line = re.sub(r"[\x00-\x08\x0a-\x1f\x7f]", "", line)
    lines, current, size = [], "", 0
    for ch in line:
        n = len(ch.encode("utf-8"))
        if size + n > 75:
            lines.append(current)
            current, size = " ", 1  # a continuation line starts with one space
        current += ch
        size += n
    lines.append(current)
    return "\r\n".join(lines)


def uid(e):
    # The calendar's own entry id, so an edited title stays the same event.
    m = re.search(r"/(\d+)/?$", e.get("url", ""))
    key = m[1] if m else re.sub(r"[^0-9a-z]+", "-", lower(f"{e['start']} {e['title']}")).strip("-")
    return f"akademik-{key}@boun.app"


def academic_year(e):
    """2025 for an entry that ends from 2025-09-01 to 2026-08-31: the academic
    year runs from September. By the end, so an entry not over yet is always
    in the current academic year or a later one."""
    year, month = int(e["end"][:4]), int(e["end"][5:7])
    return year if month >= 9 else year - 1


def year_name(year):
    """2025 -> '2025-2026'."""
    return f"{year}-{year + 1}"


def feed_events(events):
    """academic.ics's entries: the latest academic year in the data and the one
    before it. The data sets the window, not the clock, so the feed is the same
    whenever it is written."""
    latest = max(map(academic_year, events), default=0)
    return [e for e in events if academic_year(e) >= latest - 1]


CALENDAR_NAME = "Boğaziçi Akademik Takvimi"


def ics(events, name=CALENDAR_NAME):
    """The events as an iCalendar feed of all-day events, CRLF line ends, folded lines.

    The header matches sinebu.ics: Istanbul as the calendar's zone (Google
    reads X-WR-TIMEZONE, the rest the VTIMEZONE) and a hint to re-read it
    twice a day. DESCRIPTION repeats the category and the official page,
    because most calendar apps show neither CATEGORIES nor URL. The app's
    "add this date" (lib/calendar.ts) builds the same event.
    """
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//boun.app//Akademik Takvim//TR",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{name}",
        "X-WR-CALDESC:Boğaziçi Üniversitesi akademik takviminden öğrencilere dönük tarihler (boun.app)",
        "X-WR-TIMEZONE:Europe/Istanbul",
        "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
        "X-PUBLISHED-TTL:PT12H",
        *VTIMEZONE,
    ]
    for e in events:
        start = datetime.date.fromisoformat(e["start"])
        end = datetime.date.fromisoformat(e["end"]) + datetime.timedelta(days=1)  # DTEND is exclusive
        lines += [
            "BEGIN:VEVENT",
            f"UID:{uid(e)}",
            f"DTSTAMP:{DTSTAMP}",
            f"DTSTART;VALUE=DATE:{start:%Y%m%d}",
            f"DTEND;VALUE=DATE:{end:%Y%m%d}",
            f"SUMMARY:{text(e['title'])}",
            "TRANSP:TRANSPARENT",
        ]
        if "gone_since" in e:
            lines.append("STATUS:CANCELLED")  # removed from the calendar: a subscriber's copy is marked, not left as it was
        if details := [e[k] for k in ("category", "url") if k in e]:
            lines.append(f"DESCRIPTION:{text(chr(10).join(details))}")
        if "category" in e:
            lines.append(f"CATEGORIES:{text(e['category'])}")
        if "url" in e:
            lines.append(f"URL:{e['url']}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "".join(fold(line) + "\r\n" for line in lines)
