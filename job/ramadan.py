"""Ramadan hours: ramadan.json, the cafeteria's sahur and iftar windows.

Each Ramadan the cafeteria announces its hours for the month ("Ramazan Ayı
Yemekhane Saatleri"): a sahur window before dawn and one evening window,
"Akşam ve İftar", in place of dinner. It serves no separate menu: the
Ramadan days in the data have the usual lunch and dinner. The announcement
is a title in announcements.json with a 400-character preview, so this
reads its page, once, as job/prices.py does for prices.

Three are known, seen on 2026-12-07 (6693 of 2024, 6713 of 2025, 6734 of
2026). Two shapes give the windows:

- one line each: "Sahur Servisi: 04:30 – 06:30" (2026);
- a heading and two lines: "Sahur Servisi Saatleri:", "Başlangıç: 04:00",
  "Bitiş: 06:00" (2024, 2025).

Around them, every line must be one this module knows: the greeting, the
sentence before the windows, the campuses served ("Kuzey, Güney, Anadolu
Hisarı, Kandilli ve Kilyos Kampüs yemekhanelerinden"), the kiosk's closing
time, the sentence saying sahur can be taken away as a package during dinner
hours, the closing line. A take-away section (2024's four delivery points,
2025's "Paket Yemek Servisi") is not read, but a time, a date or another
service in it fails the page like any line of unknown shape: a sentence the
parser skips could move a window. A page that fails keeps its link and the
reason, and no window. Nothing is guessed.

None says which days Ramadan is. The days are Diyanet's (RAMADAN below); an
announcement belongs to the Ramadan that starts at most LEAD days after it
and has not ended. Nothing depends on the day the job runs.

Every announcement read stays in ramadan.json, newest first. One with hours
is never fetched again. One without is fetched again only while it is the
newest Ramadan announcement, and that one failing is a failure of the
source, so job/health.py opens an issue after three runs.
"""

import datetime
import re
import time

from job import announcements

# Ramadan in Türkiye: the first day of fasting (1 Ramazan) and the last, the
# day before Ramazan Bayramı, from Diyanet's lists of religious days
# (vakithesaplama.diyanet.gov.tr: dinigunler.php?yil=2024 to 2026,
# icerik.php?icerik=154 for 2027, 185 to 188 for 2028 to 2031), read
# 2026-12-08. 1452 starts in December 2030: a year can hold two.
RAMADAN = {
    1445: ("2024-03-11", "2024-04-09"),
    1446: ("2025-03-01", "2025-03-29"),
    1447: ("2026-02-19", "2026-03-19"),
    1448: ("2027-02-08", "2027-03-08"),
    1449: ("2028-01-28", "2028-02-25"),
    1450: ("2029-01-16", "2029-02-13"),
    1451: ("2030-01-05", "2030-02-03"),
    1452: ("2030-12-26", "2031-01-23"),
}
LEAD = datetime.timedelta(days=30)  # the three known came 2 or 3 days before

# A Ramadan hours announcement: 6693 "Ramazan Ayı Yemekhane Saatleri Hk.",
# 6734 "Ramazan Ayı Yemekhane ve Kiosk Büfe Hizmet Saatleri". Not 6735,
# "Kiosk Büfede Ramazan Ayı Hafta Sonu Akşam Paket Yemek Saatleri": the
# kiosk is not a cafeteria.
TITLE = re.compile(r"(?=.*\bramazan\b)(?=.*\byemekhane)(?=.*\bsaat)")

LABELS = {"sahur": "sahur", "akşam ve iftar": "iftar", "öğle": "lunch", "öğle yemeği": "lunch"}
LABEL = "(" + "|".join(sorted(LABELS, key=len, reverse=True)) + ")"
TIME = r"(\d{2}:\d{2})"
DASH = r" ?[–-] ?"
ONE_LINE = re.compile(rf"{LABEL} servisi: {TIME}{DASH}{TIME}")
HEADING = re.compile(rf"{LABEL} servisi saatleri:")
START = re.compile(rf"başlangıç: {TIME}")
END = re.compile(rf"bitiş: {TIME}")
KIOSK = re.compile(rf"kiosk büfe kapanış saati: {TIME}")
CAMPUS_LINE = re.compile(r"belirtilen zaman dilimleri içerisinde (.+) kampüs yemekhanelerinden hizmet alabilirsiniz\.")
CAMPUSES = {c.lower(): c for c in ("Kuzey", "Güney", "Anadolu Hisarı", "Kandilli", "Kilyos")} | {"hisar": "Hisar"}
SAHUR_PACKAGE = re.compile(
    r"(?:ayrıca, )?akşam yemeği saatleri içerisinde yemekhanelerimizden"
    r"(; kiosk büfe kapanış saatine kadar ise kiosk büfeden)? sahur yemeğinizi paket olarak temin edebilirsiniz\."
)
GREETING = re.compile(r"değerli öğrencilerimiz,")
INTRO = re.compile(r".*\bramazan ayı.*aşağıdaki (?:gibidir|şekilde uygulanacaktır):")
CLOSING = re.compile(r"bilgilerinize sunar,.*")
# A take-away section: what follows it is about packages, not the windows.
TAKE_AWAY = re.compile(
    rf"iftar öğünü için hafta içi {TIME}{DASH}{TIME} saatleri arasında aşağıda belirtilen \d+ noktada "
    r"paket yemek dağıtım hizmeti verilecektir\.|paket yemek servisi:"
)
# What a take-away line may not hold: a time ("19:00", "19.00"), a date, a service.
UNSAFE = re.compile(r"\d{1,2}[:.]\d{2}|servis")


def ramadan_of(date):
    """{"first_day", "last_day"} of the Ramadan an announcement of this date is for; ValueError when none."""
    day = datetime.date.fromisoformat(date)
    for first, last in RAMADAN.values():
        if datetime.date.fromisoformat(last) >= day >= datetime.date.fromisoformat(first) - LEAD:
            return {"first_day": first, "last_day": last}
    raise ValueError(f"no Ramadan in the table starts within {LEAD.days} days of {date}")


def minutes(text):
    h, m = map(int, text.split(":"))
    if h > 23 or m > 59:
        raise ValueError(f"not a time: {text}")
    return h * 60 + m


def hours_of(lines):
    """{"hours", and "campuses", "kiosk_closes", "sahur_package" where stated} from the text's lines."""
    out, hours, heading, take_away = {}, {}, None, False

    def window(label, start, end):
        meal = LABELS[label]
        if meal in hours:
            raise ValueError(f"two windows for {label}")
        if minutes(start) >= minutes(end):
            raise ValueError(f"{label} ends before it starts: {start} – {end}")
        hours[meal] = {"start": start, "end": end}

    for line in lines:
        text = announcements.lower(line)
        if heading:
            label, start = heading
            if start is None and (m := START.fullmatch(text)):
                heading = label, m[1]
            elif start is not None and (m := END.fullmatch(text)):
                window(label, start, m[1])
                heading = None
            else:
                raise ValueError(f"{label}: no {'start' if start is None else 'end'} after the heading: {line[:80]!r}")
        elif take_away:
            if UNSAFE.search(text):
                raise ValueError(f"a time or a service in the take-away section: {line[:80]!r}")
        elif m := ONE_LINE.fullmatch(text):
            window(m[1], m[2], m[3])
        elif m := HEADING.fullmatch(text):
            heading = m[1], None
        elif m := KIOSK.fullmatch(text):
            minutes(m[1])
            out["kiosk_closes"] = m[1]
        elif m := CAMPUS_LINE.fullmatch(text):
            names = re.split(r", | ve ", m[1])
            if unknown := [n for n in names if n not in CAMPUSES]:
                raise ValueError(f"a campus of no known name: {', '.join(unknown)}")
            out["campuses"] = [CAMPUSES[n] for n in names]
        elif m := SAHUR_PACKAGE.fullmatch(text):
            out["sahur_package"] = ["dinner", "kiosk"] if m[1] else ["dinner"]
        elif TAKE_AWAY.fullmatch(text):
            take_away = True
        elif not (GREETING.fullmatch(text) or INTRO.fullmatch(text) or CLOSING.fullmatch(text)):
            raise ValueError(f"a line of no known shape: {line[:80]!r}")
    if heading:
        raise ValueError(f"{heading[0]}: the text ends inside its window")
    if missing := [m for m in ("sahur", "iftar") if m not in hours]:
        raise ValueError(f"no {' and no '.join(missing)} window")
    if "kiosk" in out.get("sahur_package", []) and "kiosk_closes" not in out:
        raise ValueError("sahur from the kiosk until it closes, with no closing time")
    return {"hours": hours, **out}


def read(page, a):
    """The facts of an announcement's page; ValueError when it is not of a known shape."""
    p = announcements.Page()
    p.feed(page)
    p.close()
    if not p.canonical or not re.search(rf"/{a['id']}/?$", p.canonical):
        raise ValueError(f"{a['url']} is not announcement {a['id']} (canonical {p.canonical!r})")
    p._break()
    return hours_of(p.lines)


def listed(items):
    """The Ramadan hours announcements in announcements.json, in its order (newest first)."""
    return [a for a in items if TITLE.match(announcements.lower(a["title"]))]


def document(get, doc, previous, sleep=time.sleep, clock=time.monotonic):
    """(ramadan.json document, [errors]) from announcements.json and the last ramadan.json."""
    known = {a["id"]: a for a in (previous or {}).get("announcements", [])}
    found = listed(doc["announcements"])
    newest = found[0]["id"] if found else None
    out, errors, started = dict(known), [], None
    for a in found:
        had = known.get(a["id"])
        if had and ("hours" in had or a["id"] != newest):
            continue
        if started is not None:
            sleep(max(0.0, announcements.PAGE_INTERVAL - (clock() - started)))
        started = clock()
        entry = {k: a[k] for k in ("id", "url", "title", "date")}
        try:
            entry["ramadan"] = ramadan_of(a["date"])
        except ValueError as e:
            out[a["id"]] = entry | {"problem": str(e)}
            continue
        try:
            page = get(a["url"]).decode("utf-8", "replace")
        except Exception as e:  # reported with the source; tried again on the next run
            errors.append(e)
            continue
        try:
            entry |= read(page, a)
        except ValueError as e:
            entry["problem"] = str(e)
        out[a["id"]] = entry
    if newest and (problem := out.get(newest, {}).get("problem")):
        errors.append(ValueError(f"Ramadan announcement {newest} gives no hours: {problem}"))
    items = sorted(out.values(), key=lambda a: (a["date"], int(a["id"])), reverse=True)
    return {"source": announcements.SITEMAP, "announcements": items}, errors
