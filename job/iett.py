"""İETT bus lines 59RK and 59HS: planned departures into iett.json, from iett.istanbul.

İBB's documented service for planned departures (api.ibb.gov.tr,
PlanlananSeferSaati) did not answer from GitHub's runners on 2026-12-07, so
this reads what İETT's own route pages read, with no key:

- RouteDetail?hkod=<line>, the route page: its two terminals (the hidden
  inputs SHATBASI and SHATSONU that the page's script sends) and its notes,
  which explain the letters some times carry ("S İŞARETLİ SAATLERDE ...").
- POST /tr/RouteStation/GetScheduledDepartureTimes, the timetable as an HTML
  fragment: one table per terminal ("<terminal> KALKIŞ") with three columns,
  İş Günleri, Cumartesi and Pazar. A time may carry a letter ("08:00 S").
- GET /tr/RouteStation/GetLineStatus?rcode=<line>: the line's notices as a
  JSON list of strings, such as a trip that will not run today.

None of these is documented, so anything in another shape raises and the
file keeps its last good timetable. A failing notice request is reported
but keeps the timetable, and the notices last read stay with the day they
were seen, so the app shows them on that day only.

The timetable is planned: it does not know cancellations, holidays or
traffic. Times keep the page's order, which runs from the first trip of the
day to the last; a time after midnight would come after 23:xx.

read_on is the day the timetable was first read as it stands, as in
shuttle.json, so the file changes only with the source or its notices.
"""

import json
import re
import urllib.parse

from job.shuttle import Node, tree

SITE = "https://iett.istanbul"
LINES = ("59RK", "59HS")
TIMES = f"{SITE}/tr/RouteStation/GetScheduledDepartureTimes"
DAYS = {"İş Günleri": "weekday", "Cumartesi": "saturday", "Pazar": "sunday"}
TIME = re.compile(r"(?P<h>[01]?\d|2[0-3])[:.](?P<m>[0-5]\d)(?:\s+(?P<mark>[A-ZÇĞİÖŞÜ]{1,3}))?")
MARK_NOTE = re.compile(r"(?P<mark>[A-ZÇĞİÖŞÜ]{1,3}) İŞARETLİ ")


def route_url(code):
    return f"{SITE}/RouteDetail?{urllib.parse.urlencode({'hkod': code})}"


def status_url(code):
    return f"{SITE}/tr/RouteStation/GetLineStatus?{urllib.parse.urlencode({'rcode': code})}"


def walk(node):
    """Every element below node, in document order."""
    for c in node.children:
        if isinstance(c, Node):
            yield c
            yield from walk(c)


def tagged(node, tag):
    return [n for n in walk(node) if n.tag == tag]


def by_id(node, element_id, where):
    found = [n for n in walk(node) if n.attrs.get("id") == element_id]
    if len(found) != 1:
        raise ValueError(f"{where}: expected one #{element_id}, found {len(found)}; the page layout changed")
    return found[0]


def parse_route(page, code):
    """The route page: its terminals, in the order the page sends them, and the notes explaining marks."""
    where = route_url(code)
    root = tree(page)
    if by_id(root, "hatkod", where).attrs.get("value") != code:
        raise ValueError(f"{where}: the page is not about {code}")
    terminals = [(by_id(root, i, where).attrs.get("value") or "").strip() for i in ("SHATBASI", "SHATSONU")]
    if not all(terminals) or terminals[0] == terminals[1]:
        raise ValueError(f"{where}: unrecognised terminals {terminals}")
    marks = {}
    template = by_id(root, "deparDescTemplate", where)
    hidden = set(map(id, walk(template)))
    for p in tagged(by_id(root, "routedesc", where), "p"):
        if id(p) not in hidden and (m := MARK_NOTE.match(text := p.text())):
            marks[m["mark"]] = text
    return {"terminals": terminals, "marks": marks}


def departure(cell, where):
    text = " ".join(cell.replace("\xa0", " ").split())
    m = TIME.fullmatch(text)
    if not m:
        raise ValueError(f"{where}: unrecognised departure {text!r}")
    out = {"time": f"{int(m['h']):02d}:{m['m']}"}
    if m["mark"]:
        out["mark"] = m["mark"]
    return out


def parse_times(page, code, terminals):
    """The timetable fragment: per terminal, its departures by day type."""
    where = f"{TIMES} {code}"
    tables = tree(page).find("line-table")
    if len(tables) != 2:
        raise ValueError(f"{where}: expected two timetables, found {len(tables)}; the layout changed")
    directions = []
    for table, terminal in zip(tables, terminals, strict=True):
        head = table.one("routedetailstartend", where).text()
        if head != f"{terminal} KALKIŞ":
            raise ValueError(f"{where}: a timetable headed {head!r}, expected {terminal} KALKIŞ")
        days = [th.text() for th in tagged(table, "th") if "routedetailstartend" not in th.classes]
        if days != list(DAYS):
            raise ValueError(f"{where}: unrecognised day columns {days}")
        departures = {d: [] for d in DAYS.values()}
        for tr in tagged(table, "tr"):
            cells = [td.text() for td in tagged(tr, "td")]
            if not cells:
                continue  # a header row
            if len(cells) != len(DAYS):
                raise ValueError(f"{where}: a row with {len(cells)} cells")
            for day, cell in zip(DAYS.values(), cells, strict=True):
                if cell.strip():
                    departures[day].append(departure(cell, where))
        if not any(departures.values()):
            raise ValueError(f"{where}: no departures from {terminal}")
        directions.append({"from": terminal, "departures": departures})
    return directions


def parse_notices(body, code):
    notices = json.loads(body)
    if not isinstance(notices, list) or not all(isinstance(n, str) for n in notices):
        raise ValueError(f"{status_url(code)}: expected a list of texts")
    # İETT's page turns every "?" into "'" before showing a notice: the
    # service sends apostrophes as question marks. Do as the page does.
    return list(dict.fromkeys(" ".join(n.replace("?", "'").split()) for n in notices if n.strip()))


def fetch_line(get, code):
    route = parse_route(get(route_url(code)), code)
    start, end = route["terminals"]
    form = {"rstart": start, "rend": end, "timeschule": "", "freq": "", "lngid": "1", "hCode": code}
    directions = parse_times(get(TIMES, form), code, route["terminals"])
    used = {d["mark"] for direction in directions for day in direction["departures"].values() for d in day if "mark" in d}
    line = {"code": code, "url": route_url(code), "terminals": route["terminals"], "directions": directions}
    if marks := {k: v for k, v in route["marks"].items() if k in used}:
        line["marks"] = marks
    return line


def fetch(get, existing, today):
    """(lines, errors): every line's timetable and today's notices.

    A timetable that fails raises. A notice request that fails is an error
    and keeps the notices the file had, with the day they were seen."""
    before = {line["code"]: line for line in (existing or {}).get("lines", [])}
    lines, errors = [], []
    for code in LINES:
        line = fetch_line(get, code)
        try:
            texts = parse_notices(get(status_url(code)), code)
            line["notices"] = [{"text": t, "seen_on": today.isoformat()} for t in texts]
        except Exception as e:  # the timetable is still right without them
            errors.append(e)
            line["notices"] = before.get(code, {}).get("notices", [])
        lines.append(line)
    return lines, errors


def timetable(lines):
    return [{k: v for k, v in line.items() if k != "notices"} for line in lines]


def document(lines, existing, today):
    """iett.json; read_on stays as it was while the timetables are unchanged."""
    same = existing is not None and timetable(existing.get("lines", [])) == timetable(lines)
    return {"source": SITE + "/", "read_on": existing["read_on"] if same else today.isoformat(), "lines": lines}
