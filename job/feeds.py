"""Feeds and downloads made from the published data at deploy time.

python -m job.feeds <dir>, where <dir> holds the published data (days/,
dishes.json). It writes into <dir>:

- menu.rss        RSS 2.0: lunch and dinner of the last 14 and the next 7
                  days, one item per day, in Turkish
- today.txt       today's lunch and dinner (Istanbul date) as short Turkish
                  text, for an iOS Shortcut to read aloud
- csv/<year>.csv  one row per date, meal, variant and dish; UTF-8 with a BOM
                  so Excel shows Turkish letters

Like all.json (job/bundle.py) these repeat the data branch's files, so the
site deploy makes them and they are never committed. today.txt is as fresh
as the last deploy: the data job redeploys twice a day. Standard library
only: the deploy job installs nothing.
"""

import csv
import datetime
import email.utils
import html
import io
import json
import sys
import xml.etree.ElementTree as ET
import zoneinfo
from pathlib import Path

from job import telegram

ISTANBUL = zoneinfo.ZoneInfo("Europe/Istanbul")
SITE = "https://boun.app"
FEED_URL = f"{SITE}/api/v2/menu.rss"
PAST, AHEAD = 14, 7  # days the feed covers before and after today
MEAL_NAMES = {"lunch": "Öğle", "dinner": "Akşam"}
MONTHS = ("Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
          "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık")
WEEKDAYS = ("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")
MEAL_ORDER = ("breakfast", "lunch", "dinner")
VARIANT_ORDER = ("standard", "vegan", "vegetarian", "package")
CSV_COLUMNS = ("date", "meal", "variant", "category", "name", "name_en", "kcal", "dish_id")


def turkish_date(date, year=True):
    """'8 Aralık 2026 Salı' ('8 Aralık Salı' without the year), whatever the runner's locale."""
    return f"{date.day} {MONTHS[date.month - 1]}{f' {date.year}' if year else ''} {WEEKDAYS[date.weekday()]}"


def day_link(date):
    return f"{SITE}/beta/menu/?date={date.isoformat()}"


def meal_groups(day, meal):
    """A meal as the Telegram channel writes it, without its heading: soups, mains
    (with the vegan menu's other main as 'Alternatif'), sides, extras. [] when the
    day has no standard menu for it."""
    text = telegram.meal_text(day, meal)
    return text.split("\n")[1:] if text else []


def rss(days, now):
    """The RSS document (str) for the days around now's Istanbul date, newest first."""
    today = now.astimezone(ISTANBUL).date()
    first, last = today - datetime.timedelta(days=PAST), today + datetime.timedelta(days=AHEAD)
    ET.register_namespace("atom", "http://www.w3.org/2005/Atom")
    root = ET.Element("rss", version="2.0")
    channel = ET.SubElement(root, "channel")
    for tag, text in (
        ("title", "boun.app yemek menüsü"),
        ("link", f"{SITE}/beta/menu/"),
        ("description", "Boğaziçi Üniversitesi yemekhanesinin öğle ve akşam menüsü: son 14 gün ve önümüzdeki 7 gün."),
        ("language", "tr"),
        ("lastBuildDate", email.utils.format_datetime(now.astimezone(datetime.UTC))),
    ):
        ET.SubElement(channel, tag).text = text
    ET.SubElement(channel, "{http://www.w3.org/2005/Atom}link", href=FEED_URL, rel="self", type="application/rss+xml")

    for iso in sorted(days, reverse=True):
        date = datetime.date.fromisoformat(iso)
        if not first <= date <= last:
            continue
        meals = [(MEAL_NAMES[m], groups) for m in MEAL_NAMES if (groups := meal_groups(days[iso], m))]
        if not meals:
            continue
        item = ET.SubElement(channel, "item")
        ET.SubElement(item, "title").text = turkish_date(date)
        ET.SubElement(item, "link").text = day_link(date)
        ET.SubElement(item, "guid", isPermaLink="true").text = day_link(date)
        midnight = datetime.datetime.combine(date, datetime.time(), ISTANBUL)
        ET.SubElement(item, "pubDate").text = email.utils.format_datetime(midnight)
        ET.SubElement(item, "description").text = "".join(
            f"<p><strong>{name}</strong><br>{'<br>'.join(html.escape(g) for g in groups)}</p>" for name, groups in meals
        )
    ET.indent(root, space=" ")
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="unicode") + "\n"


def today_text(days, now):
    """Today's lunch and dinner in a few short Turkish sentences."""
    today = now.astimezone(ISTANBUL).date()
    day = days.get(today.isoformat())
    lines = [f"Bugün {turkish_date(today, year=False)}."]
    meals = [(MEAL_NAMES[m], groups) for m in MEAL_NAMES if day and (groups := meal_groups(day, m))]
    if not meals:
        lines.append("Yemekhane menüsü yok.")
    lines += [f"{name}: {', '.join(groups)}." for name, groups in meals]
    return "\n".join(lines) + "\n"


def csv_rows(days, catalog):
    """Rows for every dish of every meal and variant, in date, meal, variant and menu order.
    dish_id is the dish's current id in dishes.json, so one dish counts as one id
    across the years; name is the name it had that day."""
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
                           entries.get(current, {}).get("name_en", ""), dish.get("kcal", ""), current)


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


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main(root, now=None):
    root = Path(root)
    now = now or datetime.datetime.now(datetime.UTC)
    days = {p.stem: read(p) for p in sorted(root.glob("days/*/*-*-*.json"))}
    if not days:
        raise SystemExit(f"no day files under {root}/days")
    (root / "menu.rss").write_text(rss(days, now), encoding="utf-8")
    (root / "today.txt").write_text(today_text(days, now), encoding="utf-8")
    files = csv_files(days, read(root / "dishes.json"))
    (root / "csv").mkdir(exist_ok=True)
    for year, data in files.items():
        (root / "csv" / f"{year}.csv").write_bytes(data)
    print(f"menu.rss, today.txt, csv: {', '.join(sorted(files))} ({sum(len(d) for d in files.values()) // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
