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
lists stays as it was. first_seen and last_seen are the days of the first
and the latest run that found an entry in the source. The job asks for
entries that end today or later, so a date's last_seen normally stops at its
end; a last_seen before the end means the calendar removed the entry, or
gave it a new id (then the old and the new entry both stay). academic.ics
carries every entry of academic.json.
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


def fetch(get, today):
    query = urllib.parse.urlencode({"type": CALENDAR_TYPE, "date": today, "last_date": today + WINDOW})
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


def seen(events, day):
    """The events, with first_seen and last_seen set to day where they have none."""
    return [{"first_seen": day.isoformat(), "last_seen": day.isoformat(), **e} for e in events]


def merge(older, newer):
    """Two lists of entries as one, by uid(): the newer wording and dates, the
    earlier first_seen and the later last_seen. Nothing is dropped."""
    merged = {uid(e): e for e in older}
    for e in newer:
        if (o := merged.get(uid(e))) is not None:
            e = {**e, "first_seen": min(o["first_seen"], e["first_seen"]), "last_seen": max(o["last_seen"], e["last_seen"])}
        merged[uid(e)] = e
    return sorted(merged.values(), key=lambda e: (e["start"], e["end"], e["title"], e.get("url", "")))


def document(items, old, today, confirmed=None):
    """academic.json: the entries of old (the file as the last run left it, or
    None) with the entries the source lists today merged in.

    confirmed is the day of the run that last wrote old: an entry of a file
    from before first_seen and last_seen were recorded was in the source then.
    """
    listed = [event(x) for x in items if not NOT_FOR_STUDENTS.search(lower(x["adi"]))]
    if not listed:
        # The calendar always has something within WINDOW; an empty answer
        # means the endpoint changed, and the files would go quiet.
        raise RuntimeError(f"no academic calendar entries from {today} in {JSON_URL}")
    kept = seen(old["events"] if old else [], confirmed or today)
    return {"source": CALENDAR, "events": merge(kept, seen(listed, today))}


def text(value):
    """An RFC 5545 TEXT value."""
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def fold(line):
    """Split a content line into lines of at most 75 octets, never inside a UTF-8 character."""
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


def ics(events):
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
        "X-WR-CALNAME:Boğaziçi Akademik Takvim",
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
        if details := [e[k] for k in ("category", "url") if k in e]:
            lines.append(f"DESCRIPTION:{text(chr(10).join(details))}")
        if "category" in e:
            lines.append(f"CATEGORIES:{text(e['category'])}")
        if "url" in e:
            lines.append(f"URL:{e['url']}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "".join(fold(line) + "\r\n" for line in lines)
