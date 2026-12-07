"""University events: events.json from the official event calendar.

The calendar at https://takvim.bogazici.edu.tr/ has two lists, "BÜ
Etkinlikleri" (type 1) and "Öğrenci Etkinlikleri" (type 2). Its pages load
them from /<lang>/json?type=<n>&date=<YYYY-MM-DD>&last_date=<YYYY-MM-DD>,
a JSON list (served as text/html) of the events that start in the range.
start_date and end_date are Istanbul time, "YYYY-MM-DD HH:MM:SS".

The English list (/en/json) holds separate entries with their own ids, and
only a few: none after May 2025 as of 2026-12-07. An English entry with the
same start and end as exactly one Turkish entry of the same list is that
event in English; one without a match is kept on its own.

As of 2026-12-07 the calendar is thin: 15 events in 2026, the last on
2026-12-02, and none in the student list since 2024-12-17. So the job asks
for a year back as well as half a year ahead: the past year proves the
endpoint still answers in this layout, and only events that end today or
later are written. An empty past year, or an entry without the fields
below, raises instead of writing an empty file.
"""

import datetime
import json
import re
import urllib.parse

SITE = "https://takvim.bogazici.edu.tr"
SOURCE = {"tr": f"{SITE}/tr", "en": f"{SITE}/en"}
LISTS = (1, 2)  # BÜ events, student events
LANGS = ("tr", "en")
BACK = datetime.timedelta(days=365)
AHEAD = datetime.timedelta(days=180)
STAMP = re.compile(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}")
LINK = re.compile(re.escape(SITE) + r"/(tr|en)/events/\S+")


def fetch(get, today):
    """{(lang, list): items} for the window around today."""
    query = urllib.parse.urlencode({"date": today - BACK, "last_date": today + AHEAD})
    answers = {}
    for lang in LANGS:
        for kind in LISTS:
            url = f"{SITE}/{lang}/json?type={kind}&{query}"
            items = json.loads(get(url))
            if not isinstance(items, list):
                raise ValueError(f"{url} returned {type(items).__name__}, expected a list")
            answers[lang, kind] = items
    return answers


def stamp(value, item):
    if not isinstance(value, str) or not STAMP.fullmatch(value):
        raise ValueError(f"event {item.get('id')}: unexpected time {value!r}")
    return value.replace(" ", "T") + "+03:00"


def entry(item, lang):
    """One calendar entry in the file's shape; raises when a field is missing or odd."""
    title = " ".join(str(item.get("adi") or "").split())
    link = item.get("link")
    if not title or not isinstance(link, str) or not LINK.fullmatch(link):
        raise ValueError(f"event {item.get('id')}: no title or an unexpected link {link!r}")
    start = stamp(item.get("start_date"), item)
    end = stamp(item.get("end_date"), item)
    e = {"title": {lang: title}, "start": start, "url": {lang: link}}
    if end >= start:  # two entries since 2013 end before they start; their end is a typo
        e["end"] = end
    place = re.sub(r"^yer:\s*", "", " ".join(str(item.get("mekan") or "").split()), flags=re.IGNORECASE)
    if place:
        e["place"] = place
    return e


def document(answers, today):
    """events.json: events that end today or later, by start time."""
    if not answers.get(("tr", 1)):
        raise RuntimeError(f"no events in the year to {today} at {SITE}/tr/json?type=1; the endpoint may have changed")
    events = []
    for kind in LISTS:
        turkish = [(item, entry(item, "tr")) for item in answers.get(("tr", kind), [])]
        events += [e for _, e in turkish]
        for item in answers.get(("en", kind), []):
            english = entry(item, "en")
            same = [e for t, e in turkish if (t["start_date"], t["end_date"]) == (item["start_date"], item["end_date"])]
            if len(same) == 1:
                same[0]["title"]["en"] = english["title"]["en"]
                same[0]["url"]["en"] = english["url"]["en"]
            else:
                events.append(english)
    upcoming = [e for e in events if e.get("end", e["start"])[:10] >= today.isoformat()]
    upcoming.sort(key=lambda e: (e["start"], e.get("end", ""), e["url"].get("tr", e["url"].get("en"))))
    return {"source": SOURCE, "events": upcoming}
