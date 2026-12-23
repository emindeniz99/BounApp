"""SineBU screenings: cinema/<YYYY-MM>.json from the program spreadsheet.

SineBU publishes each program as a spreadsheet linked from its "Aylık Program
Çizelgesi" page. The sheet is made by hand, so this does not read fixed
cells. It looks for the two kinds of rows the sheet is built from:

- a time row: two or more show times (13:30, 16:15, ...), one per column
- a day row: a date in the first filled cell, then one film per time column

A day row takes its times from the nearest time row above it, so a week with
other times keeps them. Cells outside the time columns, such as the side
table of distributors and DCP states, are ignored.

A month file is written for each month the program covers. Months before
the current one are frozen once written. In the current and later months a
day the program lists follows the program from today on (one it lists without
a film loses its screenings), an earlier day keeps what the file already has,
and a day the program no longer lists stays as it was (a new program file can
start where the old one ended).
"""

import calendar
import datetime
import html
import re
import urllib.parse
import zipfile
from collections import Counter, defaultdict
from io import BytesIO
from xml.etree import ElementTree

PROGRAM_PAGE = "https://sinebu.bogazici.edu.tr/tr/pages/aylik-program-cizelgesi/8999"
EXCEL_EPOCH = datetime.date(1899, 12, 30)
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
MONTHS = {
    m: i
    for i, m in enumerate(
        ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"],
        1,
    )
}
# Older programs put the runtime after the title: "THE INNOCENT / MASUM (98')".
RUNTIME = re.compile(r"\s*\((\d{1,3})\s*['\u2019]\)\s*$")


def cell_position(ref):
    """'B12' -> (12, 2)."""
    letters = ref.rstrip("0123456789")
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return int(ref[len(letters) :]), n


def sheets(data):
    """Yield each worksheet as {row: {column: str or float}}.

    XML note: CPython's expat limits entity expansion (billion laughs) and
    ElementTree never fetches external entities, so the file from the
    university's server is parsed with the standard library.
    """
    z = zipfile.ZipFile(BytesIO(data))
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        root = ElementTree.fromstring(z.read("xl/sharedStrings.xml"))  # noqa: S314 (see XML note above)
        shared = ["".join(t.text or "" for t in si.iter(f"{{{NS['m']}}}t")) for si in root.findall("m:si", NS)]
    for name in sorted(n for n in z.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)):
        rows = {}
        for c in ElementTree.fromstring(z.read(name)).iter(f"{{{NS['m']}}}c"):  # noqa: S314
            kind, v = c.get("t"), c.find("m:v", NS)
            if kind == "inlineStr":
                value = "".join(t.text or "" for t in c.iter(f"{{{NS['m']}}}t"))
            elif v is None or v.text is None:
                continue
            elif kind == "s":
                value = shared[int(v.text)]
            elif kind in ("str", "e", "b"):
                value = v.text
            else:
                value = float(v.text)
            if isinstance(value, str):
                value = " ".join(value.split())
                if not value:
                    continue
            row, col = cell_position(c.get("r", ""))
            rows.setdefault(row, {})[col] = value
        yield rows


def show_time(value):
    """A show time as 'HH:MM', or None. Excel stores times as a fraction of a day."""
    if isinstance(value, float) and 0 < value < 1:
        minutes = round(value * 1440)
    elif isinstance(value, str) and (m := re.fullmatch(r"(\d{1,2})\s*[:.]\s*(\d{2})", value)):
        minutes = int(m[1]) * 60 + int(m[2])
    else:
        return None
    return f"{minutes // 60:02d}:{minutes % 60:02d}" if 9 * 60 <= minutes < 24 * 60 else None


def show_date(value, today):
    """A date from an Excel serial, '20.11.2026', '2026-11-20' or '20 Kasım Cuma'; else None."""
    if isinstance(value, float):
        return (
            EXCEL_EPOCH + datetime.timedelta(days=int(value)) if 40000 < value < 60000 and value.is_integer() else None
        )
    text = value.replace("İ", "i").replace("I", "ı").lower()
    if m := re.fullmatch(r"(\d{1,2})[./](\d{1,2})[./](\d{4})", text.split(" ")[0]):
        return datetime.date(int(m[3]), int(m[2]), int(m[1]))
    if m := re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", text):
        return datetime.date(int(m[1]), int(m[2]), int(m[3]))
    if (m := re.match(r"(\d{1,2})\s+(\w+)", text)) and m[2] in MONTHS:
        # No year: take the one that puts the date nearest to today.
        day, month = int(m[1]), MONTHS[m[2]]
        years = [y for y in (today.year - 1, today.year, today.year + 1) if day <= calendar.monthrange(y, month)[1]]
        candidates = [datetime.date(y, month, day) for y in years]  # 29 February is not in every year
        return min(candidates, key=lambda d: abs(d - today))
    return None


def is_film(value):
    # Any text that is not a dash or a time; numbers in film columns are
    # leftovers in the sheet. One letter is a title too (Fritz Lang's "M").
    return isinstance(value, str) and value != "-" and show_time(value) is None


def has_film(shows):
    return any(f != "-" for f in shows.values())


def parse(data, today):
    """{date: {"HH:MM": film or "-"}} for every day the spreadsheet lists, all "-" on a day without a film."""
    days = {}
    for rows in sheets(data):
        dated = {r: (col, show_date(cells[col], today)) for r, cells in rows.items() if (col := min(cells))}
        dated = {r: (col, d) for r, (col, d) in dated.items() if d}
        if not dated:
            continue
        date_col = Counter(col for col, _ in dated.values()).most_common(1)[0][0]
        times = {}
        for r in sorted(rows):
            cells = rows[r]
            if r in dated and dated[r][0] == date_col:
                if not times:
                    continue  # a day before any time row: nothing to place it with
                shows = {t: cells[c] if is_film(cells.get(c)) else "-" for c, t in sorted(times.items())}
                if has_film(shows) or dated[r][1] not in days:
                    days[dated[r][1]] = shows
                continue
            found = {c: t for c, v in cells.items() if (t := show_time(v))}
            if len(found) >= 2:
                if date_col in found:
                    # Some sheets put the first time above the dates instead
                    # of above the first film.
                    t = found.pop(date_col)
                    found[next(c for c in range(date_col + 1, date_col + 10) if c not in found)] = t
                times = found
    return days


def program_files(page, base=PROGRAM_PAGE):
    # A link may hold a space or a Turkish letter ("Program Ocak Şubat 2027.xlsx"),
    # which a browser encodes and urllib refuses; an encoded one ("%20") stays as it is.
    links = (html.unescape(link) for link in re.findall(r'href="([^"]+\.xlsx)"', page, re.I))
    return list(dict.fromkeys(urllib.parse.quote(urllib.parse.urljoin(base, link), safe="%/:?&=#+,;@!$'()*~") for link in links))


def fetch_program(get, today):
    """{date: (file url, {"HH:MM": film or "-"})} from every spreadsheet the page links; later links win,
    but a day without a film in one never hides the films another has for it."""
    page = get(PROGRAM_PAGE).decode("utf-8", "replace")
    days = {}
    for url in program_files(page):
        parsed = parse(get(url), today)
        if not any(map(has_film, parsed.values())):
            # A file that yields nothing means the layout changed beyond what
            # parse() recognises. Fail, so the run shows up as an error.
            raise ValueError(f"no screenings found in {url}")
        days.update((d, (url, shows)) for d, shows in parsed.items() if has_film(shows) or d not in days)
    return days


def screenings(date, shows):
    out = []
    for time, film in sorted(shows.items()):
        if film == "-":
            continue
        m = RUNTIME.search(film)
        s = {"date": date.isoformat(), "time": time, "title": " ".join(film[: m.start()].split()) if m else film}
        if m:
            s["minutes"] = int(m[1])
        out.append(s)
    return out


def month_files(program, existing, today):
    """{"YYYY-MM": cinema document} to write; existing is {"YYYY-MM": document already on disk}."""
    months = defaultdict(dict)
    for d, entry in program.items():
        months[d.strftime("%Y-%m")][d] = entry
    docs = {}
    for month, days in sorted(months.items()):
        old = existing.get(month)
        if old is not None and (old.get("origin") != "sinebu" or month < today.strftime("%Y-%m")):
            continue  # migrated from Firestore, or a past month already written
        by_date = defaultdict(list)
        for s in (old or {}).get("screenings", []):
            by_date[s["date"]].append(s)
        for d, (_, shows) in sorted(days.items()):
            if d >= today or d.isoformat() not in by_date:
                by_date[d.isoformat()] = screenings(d, shows)
        if old is None and not any(by_date.values()):
            continue  # a month without a program has no file
        docs[month] = {
            "month": month,
            "origin": "sinebu",
            "source": days[max(days)][0],  # the file that lists the month's last day
            "screenings": sorted(
                (s for day in by_date.values() for s in day), key=lambda s: (s["date"], s.get("time", ""))
            ),
        }
    return docs
