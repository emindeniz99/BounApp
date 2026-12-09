"""Send today's menu as a OneSignal web push, the old page's daily notification.

python -m job.push --data <dir> --meals lunch,dinner [--post]
python -m job.push --data <dir> --favorites          (dry run only)

The old page asked "Yemek Listesini günlük Web Push olarak göndermemizi ister
misiniz? (iOS hariç) 11.15 16.45": a push at 11:15 (lunch and dinner) and at
16:45 (dinner), Istanbul time, as the Telegram channel posts. The words are
job/telegram.py's, cut to fit a notification: OneSignal recommends a web push
title of 60-80 characters and a message of about 150, and no setting stops a
phone or browser from cutting a longer one
(https://documentation.onesignal.com/docs/en/push). So the extras (salad,
dessert, drink) go, and each meal is one line:

    title: Öğle ve Akşam
    body:  Öğle: Süzme Mercimek Çorbası, Et Haşlama (Alternatif: Ispanak Graten), ...
           Akşam: Tavuk Suyu Çorbası, Izgara Köfte (Alternatif: Pırasa Yemeği), ...

A single meal has its name as the title and its dishes as the body. Dishes
go by their dishes.json display names, as in the channel and the app. A tap
opens https://boun.app/. A day or meal the data does not have sends nothing
and makes no request.

The daily pushes are sent at those times by the Cloudflare Worker in
notify/, with the body menu_payloads() makes here (job/notify.py writes it
out for each day), once the owner gives it the key. This command is the
manual run, push.yml.

The request is OneSignal's Create message API for push
(https://documentation.onesignal.com/reference/push-notification, guide at
https://documentation.onesignal.com/reference/create-message): POST
https://api.onesignal.com/notifications?c=push with "Authorization: Key
<App API key>", web push only (isAnyWeb), to the segment ONESIGNAL_SEGMENT
(default "Subscribed Users", the name OneSignal's docs and older apps use; newer
dashboards may call it "Total Subscriptions"). Text goes under "en", the
language OneSignal requires and gives to every subscriber whose language has
no entry of its own. An idempotency key made from the date and meals stops a
second run on the same day from sending again (OneSignal keeps it 30 days).

--favorites prepares favorite-dish alerts: for each dish served at the meals
asked, one push to the subscribers whose OneSignal user has the tag of any
spelling of that dish (see favorite_tag and favorite_tags; the app sets the
tags, app/src/lib/onesignal.ts). Spellings are one dish by dish_key, through
dishes.json "keys" when the catalog has them, so the push joins the names the
catalog joined. The tags come from the menu's names, which phones store; the
text names the dish by its display name. It is a
dry run only until the app's tags are switched on.

Without --post it prints the JSON it would send and sends nothing; with the
key set it also checks the key and that the segment exists (View segments,
https://documentation.onesignal.com/reference/view-segments). The key comes
from the environment (ONESIGNAL_REST_API_KEY) and is never printed.
"""

import argparse
import datetime
import json
import os
import sys
import urllib.error
import urllib.request
import uuid
import zoneinfo
from pathlib import Path

from job import telegram
from job.dishes import dish_key, name_key

# Public: the web SDK sends it from every page (app/src/lib/onesignal.ts).
APP_ID = "16a94c8d-5853-4ef9-b16e-a46f7d509fc2"
API = "https://api.onesignal.com"
SEGMENT = "Subscribed Users"
SITE = "https://boun.app/"
ISTANBUL = zoneinfo.ZoneInfo("Europe/Istanbul")
TITLES = {"lunch": "Öğle", "dinner": "Akşam"}
MEAL_WORDS = {"lunch": "öğle", "dinner": "akşam"}
# app/src/lib/onesignal.ts writes the same tags; its tests share these vectors.
TAG_PREFIX = "fav_"


def meal_line(day, meal, catalog=None):
    """One meal's dishes on one line, Telegram's words without the extras; None without a menu."""
    groups = telegram.meal_groups(day, meal, catalog)
    if not groups:
        return None
    kept = [names for category, names in groups if category != "extra"] or [names for _, names in groups]
    return ", ".join(", ".join(names) for names in kept)


def notification(day, meals, catalog=None):
    """(title, body) for the meals the day has, or None when it has none of them.
    catalog: dishes.json, for the display names."""
    lines = [(meal, line) for meal in meals if (line := meal_line(day, meal, catalog))]
    if not lines:
        return None
    if len(lines) == 1:
        meal, line = lines[0]
        return TITLES[meal], line
    return " ve ".join(TITLES[m] for m, _ in lines), "\n".join(f"{TITLES[m]}: {line}" for m, line in lines)


def favorite_tag(key):
    """The OneSignal tag key for a favorite, from its name key (dishes.name_key,
    the app's nameKey): "fav_" and the FNV-1a 32-bit hash of its UTF-8 bytes in
    hex. A fixed short ASCII key, because OneSignal documents no limit on the
    length or characters of a tag key, and Turkish letters and spaces would
    depend on that."""
    h = 0x811C9DC5
    for byte in key.encode("utf-8"):
        h = ((h ^ byte) * 0x01000193) & 0xFFFFFFFF
    return f"{TAG_PREFIX}{h:08x}"


def favorites_served(day, meals, keys=None):
    """[(name, [meals])] for every dish at the meals asked, any variant, once per
    dish_key: "Zy.Barbunya" and "Zy. Barbunya" in one day are one dish.
    keys: dishes.json "keys"; the groups file's when None."""
    found = {}
    for meal in meals:
        for ids in (day["meals"].get(meal) or {}).values():
            for i in ids:
                name = day["dishes"].get(i, {}).get("name")
                if not name:
                    continue
                entry = found.setdefault(dish_key(name, keys), (name, []))
                if meal not in entry[1]:
                    entry[1].append(meal)
    return list(found.values())


def favorite_tags(name, names, keys=None):
    """The tags of every name key a phone may have stored for this dish: the
    app keeps a favorite under the name_key of the spelling it was shown, so
    a "Zy.Barbunya" favorite must hear of a "Zy. Barbunya" day. names: every
    dish name known (the day files); name itself always counts."""
    key = dish_key(name, keys)
    stored = {name_key(name)} | {name_key(n) for n in names if dish_key(n, keys) == key}
    return sorted(favorite_tag(k) for k in stored)


def favorite_notification(name, meals):
    return "Favorin bugün menüde", f"{name}: bugün {' ve '.join(MEAL_WORDS[m] for m in meals)} yemeğinde."


def payload(title, body, audience, label):
    """The Create message body; audience is {"included_segments": [...]} or {"filters": [...]}."""
    return {
        "app_id": APP_ID,
        "target_channel": "push",
        "isAnyWeb": True,
        **audience,
        "headings": {"en": title},
        "contents": {"en": body},
        "url": SITE,
        "name": label[:128],
        "idempotency_key": str(uuid.uuid5(uuid.NAMESPACE_URL, f"{SITE}push/{label}")),
    }


def menu_payloads(day, meals, date, segment, catalog=None):
    note = notification(day, meals, catalog) if day else None
    if not note:
        return []
    return [payload(*note, {"included_segments": [segment]}, f"menu {date} {','.join(meals)}")]


def favorite_payloads(day, meals, date, names=(), keys=None, catalog=None):
    """One push per dish, to every subscriber with a tag of any of its spellings
    in names or in the day: tag filters joined by {"operator": "OR"}, at most
    200 entries in all (https://documentation.onesignal.com/reference/push-notification);
    a dish has a handful of spellings. The text names the dish by its display
    name in catalog (dishes.json), the menu's own without it."""
    if not day:
        return []
    names = [*names, *(d["name"] for d in day["dishes"].values() if d.get("name"))]
    shown = {d["name"]: telegram.display_name(i, d, catalog) for i, d in day["dishes"].items() if d.get("name")}
    out = []
    for name, served in favorites_served(day, meals, keys):
        filters = []
        for tag in favorite_tags(name, names, keys):
            if filters:
                filters.append({"operator": "OR"})
            filters.append({"field": "tag", "key": tag, "relation": "exists"})
        label = f"favorite {date} {favorite_tag(name_key(name))}"
        out.append(payload(*favorite_notification(shown.get(name, name), served), {"filters": filters}, label))
    return out


def known_names(data):
    """Every dish name in the day files under data."""
    return {d["name"] for p in sorted((data / "days").glob("*/*-*-*.json"))
            for d in json.loads(p.read_text(encoding="utf-8"))["dishes"].values()}


def call(key, method, path, body=None):
    """A REST call; raises RuntimeError with OneSignal's errors, never the key."""
    req = urllib.request.Request(  # noqa: S310 (fixed https URL)
        API + path,
        data=None if body is None else json.dumps(body).encode(),
        method=method,
        headers={
            "Authorization": f"Key {key}",
            "Content-Type": "application/json; charset=utf-8",
            "Accept": "application/json",
            "User-Agent": "boun.app push job",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:  # noqa: S310
            return json.load(resp)
    except urllib.error.HTTPError as e:
        try:
            errors = json.load(e).get("errors")
        except (ValueError, AttributeError):
            errors = None
        detail = f"HTTP {e.code}" + (f": {errors}" if errors else "")
    except urllib.error.URLError as e:
        detail = f"could not reach OneSignal ({type(e.reason).__name__})"
    raise RuntimeError(f"{method} {path.split('?')[0]}: {detail}".replace(key, "***"))


def check(key, segment):
    """Fail unless the key works for the app and, when given, the segment exists."""
    reply = call(key, "GET", f"/apps/{APP_ID}/segments?limit=300")
    names = [s.get("name") for s in reply.get("segments", []) if s.get("is_active", True)]
    if segment and segment not in names:
        raise RuntimeError(f"segment {segment!r} not found; the app has: {', '.join(map(str, names)) or 'none'}")
    print(f"The key works; {len(names)} segments" + (f", {segment!r} among them." if segment else "."))


def send(key, body):
    reply = call(key, "POST", "/notifications?c=push", body)
    if not reply.get("id"):
        # HTTP 200 with an empty id: valid, but no subscriber matched.
        return f"not sent: {reply.get('errors') or 'no subscriber matched'}"
    return f"sent: {reply['id']}"


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True, type=Path)
    parser.add_argument("--meals", default="lunch,dinner")
    parser.add_argument("--favorites", action="store_true", help="favorite-dish alerts by tag (dry run only)")
    parser.add_argument("--date", help="YYYY-MM-DD; default: today in Istanbul")
    parser.add_argument("--post", action="store_true", help="send; without it, check and print only")
    args = parser.parse_args(argv)

    meals = [m for m in args.meals.split(",") if m]
    if unknown := set(meals) - set(TITLES):
        parser.error(f"unknown meals: {', '.join(sorted(unknown))}")
    if args.favorites and args.post:
        parser.error("--favorites is a dry run only until the app sets favorite tags")
    date = args.date or datetime.datetime.now(ISTANBUL).date().isoformat()
    path = args.data / "days" / date[:4] / f"{date}.json"
    day = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    segment = os.environ.get("ONESIGNAL_SEGMENT") or SEGMENT
    catalog = telegram.catalog_of(args.data)
    if args.favorites:
        # dishes.json "keys", or the groups file's without a catalog
        keys = catalog.get("keys") if catalog else None
        bodies = favorite_payloads(day, meals, date, known_names(args.data), keys, catalog)
    else:
        bodies = menu_payloads(day, meals, date, segment, catalog)

    print(f"{date}, {', '.join(meals)}{', favorites' if args.favorites else ''}: {len(bodies)} notifications")
    if not bodies:
        print("(nothing to send: no menu for these meals)")
        return 0
    print(json.dumps(bodies, ensure_ascii=False, indent=2))

    key = os.environ.get("ONESIGNAL_REST_API_KEY", "")
    if not key:
        if args.post:
            print("ONESIGNAL_REST_API_KEY is not set.", file=sys.stderr)
            return 1
        print("Dry run: not sent. ONESIGNAL_REST_API_KEY is not set, so the key and segment were not checked.")
        return 0
    try:
        check(key, None if args.favorites else segment)
        for body in bodies:
            if not args.post:
                print("Dry run: not sent.")
                continue
            outcome = send(key, body)
            print(f"{body['name']}: {outcome}")
            if outcome.startswith("not sent"):
                raise RuntimeError(f"the menu reached nobody in {segment!r}")
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
