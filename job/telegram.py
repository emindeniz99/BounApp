"""Post today's menu to the boun.app Telegram channel (t.me/BounApp).

python -m job.telegram --data <dir> --meals lunch,dinner [--post]
python -m job.telegram --data <dir> --announcements [--post]

Reads today's day file (Istanbul date) from the data branch and posts the
meals asked for, in the format the channel has used since 2019:

    ÖĞLE
    Süzme Mercimek Çorbası
    Et Haşlama (Alternatif: Ispanak Graten)
    Nohutlu Pirinç Pilavı, Domates Soslu Makarna
    Profiterol, Portakallı Gazoz, Mercimekli Kuskus Salatası

The alternative is the vegan menu's main dish when the standard menu has
another one. A day or meal the data does not have posts nothing, as the
old poster did.

Each dish is named by its display name in dishes.json ("Süzme Mercimek
Çorbası" for the menu's "Süzme Mercimek Çorba"), as the app shows it; the
day file keeps the menu's own spelling. Without dishes.json, or for a dish
it does not list, the post uses the menu's name.

--announcements posts, instead of the menu, each cafeteria announcement in
announcements.json whose first_seen is today (Istanbul date), one message
each, oldest first. Nothing records what was posted: each announcement has
one first_seen date, so one run a day after the day's last data run (the
data job runs at 05:31 and 10:31; the 16:45 post) posts each once. A day that run is skipped
loses that day's announcements; a second run on the same day posts them
again. A first data run's backlog is never posted (announcements.fresh).

--window 11:00-13:30 posts only when the Istanbul time of day is inside that
window, and otherwise prints why and sends nothing. The scheduled runs pass
one: GitHub starts a scheduled run when it can, and on 2026-12-08 it started
the 11:15 run at 23:22 and the 16:45 run at 03:20 the next night. A menu
posted then is no use, and the night run posted the next day's dinner.

Without --post it prints the message and checks that the bot can post to
the channel, and sends nothing. The token comes from the environment
(TELEGRAM_BOT_TOKEN) and is never printed: errors show Telegram's own
description only.
"""

import argparse
import datetime
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
import zoneinfo
from pathlib import Path

from job.announcements import fresh

CHAT = "@BounApp"
ISTANBUL = zoneinfo.ZoneInfo("Europe/Istanbul")
HEADINGS = {"lunch": "ÖĞLE", "dinner": "AKŞAM"}


def catalog_of(data):
    """dishes.json under data, or None (and a note) when the data has none."""
    path = data / "dishes.json"
    if not path.exists():
        print("dishes.json is missing: dishes keep the menu's own names.", file=sys.stderr)
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def display_name(dish_id, dish, catalog):
    """The name to show for a dish of a day file: its dishes.json entry's
    display_name, found through "aliases" as the app's entryOf finds it, else
    the menu's own name. catalog: dishes.json, or None."""
    entry = catalog["dishes"].get(catalog.get("aliases", {}).get(dish_id, dish_id), {}) if catalog else {}
    return entry.get("display_name") or dish["name"]


def meal_groups(day, meal, catalog=None):
    """[(category, names)] for one meal, soup to extra, non-empty groups only;
    None when the day has no standard menu for it. Names are display names
    from catalog (dishes.json), the menu's own without it. job/push.py and
    job/feeds.py share it."""
    variants = day["meals"].get(meal) or {}
    standard = variants.get("standard") or []
    if not standard:
        return None
    dishes = day["dishes"]

    def names(ids, category):
        return [display_name(i, dishes[i], catalog) for i in ids if dishes.get(i, {}).get("category") == category]

    mains = names(standard, "main")
    alternatives = [n for n in names(variants.get("vegan") or [], "main") if n not in mains]
    if mains and alternatives:
        mains[-1] += f" (Alternatif: {', '.join(alternatives)})"
    groups = [("soup", names(standard, "soup")), ("main", mains), ("side", names(standard, "side"))]
    groups.append(("extra", names(standard, "extra")))
    return [(category, group) for category, group in groups if group]


def meal_text(day, meal, catalog=None):
    """The lines for one meal, or None when the day has no standard menu for it."""
    groups = meal_groups(day, meal, catalog)
    if groups is None:
        return None
    return "\n".join([HEADINGS[meal], *(", ".join(group) for _, group in groups)])


def message(day, meals, catalog=None):
    parts = [text for meal in meals if (text := meal_text(day, meal, catalog))]
    return "\n\n".join(parts) or None


def announcement_text(a):
    lines = ["DUYURU", a["title"]]
    if a["body"]:
        lines += ["", a["body"]]
    return "\n".join([*lines, "", a["url"]])


def announcements_to_post(doc, date):
    """The announcements first seen on date (YYYY-MM-DD), oldest first, without a first run's backlog."""
    items = (doc or {}).get("announcements", [])
    return [a for a in reversed(items) if a["first_seen"] == date and fresh(a)]


def call(token, method, params):
    """A Bot API call; raises RuntimeError with Telegram's description, never the URL."""
    url = f"https://api.telegram.org/bot{token}/{method}"
    body = urllib.parse.urlencode(params).encode()
    try:
        with urllib.request.urlopen(url, data=body, timeout=30) as resp:  # noqa: S310 (fixed https URL)
            reply = json.load(resp)
    except urllib.error.HTTPError as e:
        try:
            reply = json.load(e)
        except ValueError:
            reply = {"ok": False, "description": f"HTTP {e.code}"}
    except urllib.error.URLError as e:
        raise RuntimeError(f"{method}: could not reach Telegram ({type(e.reason).__name__})") from None
    if not reply.get("ok"):
        raise RuntimeError(f"{method}: {reply.get('description', 'no description')}")
    return reply["result"]


def check(token, chat):
    """Fail unless the bot exists and may post in the channel."""
    me = call(token, "getMe", {})
    member = call(token, "getChatMember", {"chat_id": chat, "user_id": me["id"]})
    if member.get("status") != "administrator" or not member.get("can_post_messages", True):
        raise RuntimeError(f"@{me['username']} cannot post in {chat}: make it an admin with 'Post messages'")
    print(f"@{me['username']} can post in {chat}.")


def now():
    return datetime.datetime.now(ISTANBUL)


def in_window(window, at):
    """True when at's time of day is inside "HH:MM-HH:MM" (Istanbul)."""
    start, end = (datetime.time.fromisoformat(t) for t in window.split("-"))
    return start <= at.time() <= end


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True, type=Path)
    parser.add_argument("--meals", default="lunch,dinner")
    parser.add_argument("--announcements", action="store_true", help="post today's new announcements, not the menu")
    parser.add_argument("--date", help="YYYY-MM-DD; default: today in Istanbul")
    parser.add_argument("--window", help="HH:MM-HH:MM; post only inside this Istanbul time of day")
    parser.add_argument("--post", action="store_true", help="send; without it, check and print only")
    args = parser.parse_args(argv)

    meals = [m for m in args.meals.split(",") if m]
    if unknown := set(meals) - set(HEADINGS):
        parser.error(f"unknown meals: {', '.join(sorted(unknown))}")
    at = now()
    if args.window and not in_window(args.window, at):
        print(f"{at:%Y-%m-%d %H:%M} Istanbul is outside {args.window}: too late to post, sending nothing.")
        return 0
    date = args.date or at.date().isoformat()
    if args.announcements:
        path = args.data / "announcements.json"
        doc = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        texts = [announcement_text(a) for a in announcements_to_post(doc, date)]
        print(f"{date}, announcements first seen today: {len(texts)}")
        print("\n\n".join(texts) or "(nothing to post)")
    else:
        path = args.data / "days" / date[:4] / f"{date}.json"
        day = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        text = message(day, meals, catalog_of(args.data)) if day else None
        texts = [text] if text else []
        print(f"{date}, {', '.join(meals)}:")
        print(text or "(nothing to post: no menu for these meals)")

    token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    chat = os.environ.get("TELEGRAM_CHAT") or CHAT
    if not token:
        print("TELEGRAM_BOT_TOKEN is not set.", file=sys.stderr)
        return 1
    try:
        check(token, chat)
        for text in texts:
            if args.post:
                call(token, "sendMessage", {"chat_id": chat, "text": text, "disable_web_page_preview": "true"})
                print("Posted.")
            else:
                print("Dry run: not posted.")
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
