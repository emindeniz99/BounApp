"""One-off check for boun.app v2: can GitHub's runners reach the sources?

The v2 data job will run on GitHub Actions. University servers sometimes
refuse cloud addresses, so before building the job this script fetches each
source once and records what came back. It writes results.json to the
directory given as its only argument.
"""

import datetime
import json
import re
import ssl
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

TURKEY = datetime.timezone(datetime.timedelta(hours=3))
CERT = Path(__file__).with_name("geotrust-tls-rsa-ca-g1.pem")
YEMEKHANE = "https://yemekhane.bogazici.edu.tr"


def context(with_intermediate):
    ctx = ssl.create_default_context()
    if with_intermediate:
        ctx.load_verify_locations(cafile=str(CERT))
    return ctx


def fetch(url):
    """GET url; on a TLS failure, try again with the bundled intermediate."""
    result = {"url": url}
    for with_intermediate in (False, True):
        req = urllib.request.Request(url, headers={"User-Agent": "boun.app data job (spike)"})
        start = time.monotonic()
        try:
            with urllib.request.urlopen(req, timeout=30, context=context(with_intermediate)) as resp:
                body = resp.read()
                result.update(
                    status=resp.status,
                    bytes=len(body),
                    content_type=resp.headers.get("Content-Type"),
                    seconds=round(time.monotonic() - start, 2),
                    needed_intermediate=with_intermediate,
                )
                return result, body
        except ssl.SSLError as e:
            result["tls_error"] = str(e)
        except urllib.error.URLError as e:
            if isinstance(e.reason, ssl.SSLError):
                result["tls_error"] = str(e.reason)
                continue
            result.update(error=str(e), seconds=round(time.monotonic() - start, 2))
            return result, None
        except Exception as e:  # noqa: BLE001 (record anything; the point is to learn)
            result.update(error=f"{type(e).__name__}: {e}", seconds=round(time.monotonic() - start, 2))
            return result, None
    result["error"] = "TLS failed with and without the intermediate"
    return result, None


def month_query(today, kind):
    first = today.replace(day=1)
    last = (first + datetime.timedelta(days=32)).replace(day=1) - datetime.timedelta(days=1)
    return urllib.parse.urlencode({"type": kind, "date": first, "last_date": last})


def json_list(body):
    try:
        items = json.loads(body)
    except ValueError:
        return None
    return len(items) if isinstance(items, list) else None


def main(out):
    today = datetime.datetime.now(TURKEY).date()
    checks = []

    menu, body = fetch(f"{YEMEKHANE}/tr/json_calendar?{month_query(today, '')}")
    menu["name"] = "menu, lunch and dinner"
    menu["items"] = json_list(body) if body else None
    checks.append(menu)
    dish_link = None
    if menu["items"]:
        dish_link = next((i.get("link") for i in json.loads(body) if i.get("link")), None)

    breakfast, body = fetch(f"{YEMEKHANE}/tr/json_calendar?{month_query(today, '1')}")
    breakfast["name"] = "menu, breakfast"
    breakfast["items"] = json_list(body) if body else None
    checks.append(breakfast)

    if dish_link:
        dish, body = fetch(urllib.parse.urljoin(YEMEKHANE, dish_link))
        dish["name"] = "dish page"
        dish["mentions_kcal"] = bool(body and re.search(rb"kal", body, re.IGNORECASE))
        checks.append(dish)
    else:
        checks.append({"name": "dish page", "error": "no dish link in the menu feed"})

    program, body = fetch("https://sinebu.bogazici.edu.tr/tr/pages/aylik-program-cizelgesi/8999")
    program["name"] = "SineBU program page"
    links = re.findall(r'href="([^"]+\.xlsx)"', body.decode("utf-8", "replace"), re.IGNORECASE) if body else []
    program["xlsx_links"] = len(links)
    checks.append(program)
    if links:
        xlsx, body = fetch(urllib.parse.urljoin(program["url"], links[-1]))
        xlsx["name"] = "SineBU xlsx"
        xlsx["is_zip"] = bool(body and body[:2] == b"PK")
        checks.append(xlsx)

    query = urllib.parse.urlencode({"type": 4, "date": today, "last_date": today + datetime.timedelta(days=180)})
    calendar, body = fetch(f"https://akademiktakvim.bogazici.edu.tr/tr/json?{query}")
    calendar["name"] = "academic calendar"
    calendar["items"] = json_list(body) if body else None
    checks.append(calendar)

    weather, body = fetch(
        "https://api.open-meteo.com/v1/forecast?latitude=41.0839&longitude=29.0503"
        "&current=temperature_2m,weather_code&timezone=Europe%2FIstanbul"
    )
    weather["name"] = "weather (Open-Meteo)"
    checks.append(weather)

    report = {
        "ran_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "ok": all(c.get("status") == 200 for c in checks),
        "checks": checks,
    }
    Path(out, "results.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main(sys.argv[1])
