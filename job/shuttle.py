"""Mekik (free inter-campus shuttle) routes: shuttle.json from mekik.bogazici.edu.tr.

The index page links one page per route (route.php?id=N), and each route
page lists its stops and its departures. Each page is read in Turkish and in
English, so both names are the university's own wording. As read on
2026-12-07 (13 routes), a departure is one of:

- a time, "08:35"
- a time with day pills, "14:00" with Pzt Sal Çar Per Cum: only on those days
- a ring, "08:30 ile 19:00 arası her 5 dakikada bir"

The pages have no separate weekend, holiday or term timetables. A time
without day pills runs on every day the page does not rule out; the file
keeps the pills as ISO weekdays (1 Monday ... 7 Sunday) and invents no other
day type.

A page that does not have this shape (no stops, a departure that is neither
a time nor a ring, Turkish and English pages that disagree) raises, so the
run fails and the file keeps its last good timetable.

read_on is the day the timetable was first read as it stands; a run that
finds the same timetable keeps it, so the file changes only with the source.
"""

import html.parser
import re
import urllib.parse

INDEX = "https://mekik.bogazici.edu.tr/"
LANGS = ("tr", "en")
ROLES = {"kalkış": "departure", "ara durak": "intermediate", "varış": "arrival"}
ROLES_EN = {"departure": "departure", "intermediate stop": "intermediate", "arrival": "arrival"}
DAYS = {
    **{d: i for i, d in enumerate(["pzt", "sal", "çar", "per", "cum", "cmt", "paz"], 1)},
    **{d: i for i, d in enumerate(["mon", "tue", "wed", "thu", "fri", "sat", "sun"], 1)},
}
TIME = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
RING = {
    "tr": re.compile(r"(?P<start>\d{2}:\d{2}) ile (?P<end>\d{2}:\d{2}) arası her (?P<every>\d+) dakikada bir"),
    "en": re.compile(r"Every (?P<every>\d+) minutes between (?P<start>\d{2}:\d{2}) and (?P<end>\d{2}:\d{2})"),
}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class Node:
    def __init__(self, tag, attrs):
        self.tag = tag
        self.attrs = dict(attrs)
        self.classes = set((self.attrs.get("class") or "").split())
        self.children = []  # Nodes and text, in order

    def text(self):
        return " ".join("".join(c if isinstance(c, str) else " " + c.text() + " " for c in self.children).split())

    def own_text(self):
        """The text directly inside this element, without its child elements'."""
        return " ".join("".join(c for c in self.children if isinstance(c, str)).split())

    def find(self, cls):
        """Every element below this one with the class cls, in document order."""
        out = []
        for c in self.children:
            if isinstance(c, Node):
                if cls in c.classes:
                    out.append(c)
                out += c.find(cls)
        return out

    def one(self, cls, where):
        found = self.find(cls)
        if len(found) != 1:
            raise ValueError(f"{where}: expected one .{cls}, found {len(found)}; the page layout changed")
        return found[0]


class TreeBuilder(html.parser.HTMLParser):
    """A small element tree from the standard library's HTML parser; unclosed tags close with their parent."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root", [])
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def tree(page):
    builder = TreeBuilder()
    builder.feed(page.decode("utf-8", "replace") if isinstance(page, bytes) else page)
    builder.close()
    return builder.root


def route_url(route_id, lang):
    return f"{INDEX}route.php?{urllib.parse.urlencode({'id': route_id, 'lang': lang})}"


def route_ids(page):
    """The route ids the index links, in its order."""
    ids = []
    for a in tree(page).find("route-card"):
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(a.attrs.get("href", "")).query)
        if query.get("id", [""])[0].isdigit():
            ids.append(int(query["id"][0]))
    if not ids:
        raise ValueError(f"no route links in {INDEX}; the page layout changed")
    return list(dict.fromkeys(ids))


def departure(chip, lang, where):
    """A schedule chip as ("time", {"time", "days"?}) or ("ring", {...})."""
    if "ring-chip" in chip.classes:
        text = chip.text().replace("🔄", "").strip()
        m = RING[lang].fullmatch(text)
        if not m or not (TIME.fullmatch(m["start"]) and TIME.fullmatch(m["end"])) or m["start"] >= m["end"]:
            raise ValueError(f"{where}: unrecognised ring {text!r}")
        return "ring", {"start": m["start"], "end": m["end"], "every_minutes": int(m["every"]), "text": text}
    time = chip.own_text()
    if not TIME.fullmatch(time):
        raise ValueError(f"{where}: unrecognised departure {chip.text()!r}")
    out = {"time": time}
    pills = [p.text().lower() for p in chip.find("day-pill")]
    if pills:
        unknown = [p for p in pills if p not in DAYS]
        if unknown:
            raise ValueError(f"{where}: unrecognised day {unknown[0]!r} at {time}")
        out["days"] = sorted({DAYS[p] for p in pills})
    return "time", out


def parse_route(page, lang, where):
    """One route page: its name, stops and departures, in one language."""
    root = tree(page)
    stops = []
    for card in root.find("stop-card"):
        kind = card.one("stop-type", where).text().lower()
        roles = ROLES if lang == "tr" else ROLES_EN
        if kind not in roles:
            raise ValueError(f"{where}: unrecognised stop type {kind!r}")
        name = card.one("stop-name", where).text()
        if not name:
            raise ValueError(f"{where}: a stop without a name")
        stops.append({"role": roles[kind], "name": name})
    if len(stops) < 2:
        raise ValueError(f"{where}: {len(stops)} stops; the route is gone or the page layout changed")
    times, rings = [], []
    for chip in root.one("schedule-wrapper", where).find("schedule-chip"):
        kind, d = departure(chip, lang, where)
        (rings if kind == "ring" else times).append(d)
    if not times and not rings:
        raise ValueError(f"{where}: no departures")
    return {"name": root.one("route-title", where).text(), "stops": stops, "times": times, "rings": rings}


def order(d):
    return d["time"], d.get("days", [])


def merge(route_id, pages):
    """One route from its page in each language; the two must describe the same timetable."""
    tr, en = pages["tr"], pages["en"]
    where = route_url(route_id, "tr")
    if [s["role"] for s in tr["stops"]] != [s["role"] for s in en["stops"]]:
        raise ValueError(f"{where}: the Turkish and English pages list different stops")
    if sorted(tr["times"], key=order) != sorted(en["times"], key=order):
        raise ValueError(f"{where}: the Turkish and English pages list different times")
    strip = [{k: v for k, v in r.items() if k != "text"} for r in tr["rings"]]
    if strip != [{k: v for k, v in r.items() if k != "text"} for r in en["rings"]]:
        raise ValueError(f"{where}: the Turkish and English pages list different rings")
    route = {
        "id": route_id,
        "name": {lang: pages[lang]["name"] for lang in LANGS},
        "url": {lang: route_url(route_id, lang) for lang in LANGS},
        "stops": [
            {"role": s["role"], "name": {"tr": s["name"], "en": e["name"]}}
            for s, e in zip(tr["stops"], en["stops"], strict=True)
        ],
        # Sorted by time; the same time on other days stays a separate entry.
        "departures": sorted(
            {(d["time"], tuple(d.get("days", ()))): d for d in tr["times"]}.values(),
            key=order,
        ),
    }
    if tr["rings"]:
        route["rings"] = [
            {**{k: v for k, v in r.items() if k != "text"}, "text": {"tr": r["text"], "en": e["text"]}}
            for r, e in zip(tr["rings"], en["rings"], strict=True)
        ]
    return route


def fetch(get):
    """Every route the index links, read in both languages."""
    routes = []
    for route_id in route_ids(get(INDEX)):
        pages = {lang: parse_route(get(route_url(route_id, lang)), lang, route_url(route_id, lang)) for lang in LANGS}
        routes.append(merge(route_id, pages))
    return routes


def document(routes, existing, today):
    """shuttle.json; read_on stays as it was while the routes are unchanged."""
    if not routes:
        raise ValueError(f"no shuttle routes in {INDEX}")
    same = existing is not None and existing.get("routes") == routes
    return {"source": INDEX, "read_on": existing["read_on"] if same else today.isoformat(), "routes": routes}
