"""One-off search: what did the Wayback Machine save of the data v2 lacks?

Two gaps have no live source: SineBU's program from 2023-07 to 2026-10, and
breakfast menus before the cafeteria site moved in 2026-10. This script asks
archive.org's CDX index which captures exist for the pages and files that
held them, and writes the listing to <dir>/wayback.json. It downloads no
capture; that is a later step, once the listing shows what is worth it.
"""

import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

CDX = "https://web.archive.org/cdx/search/cdx"

# (name, url pattern, from, to, extra CDX parameters). "urlkey" lists each URL
# once; "digest" keeps every capture whose content changed, which a monthly
# program page reused under one URL needs.
URLS, VERSIONS = {"collapse": "urlkey"}, {"collapse": "digest"}
FILES = "original:(?i).*(sinebu|sine_bu|program).*"
QUERIES = [
    ("sinebu-urls", "sinebu.bogazici.edu.tr/*", "202307", "202610", URLS),
    ("sinebu-versions", "sinebu.bogazici.edu.tr/*", "202307", "202610", VERSIONS),
    ("sinebu-old-domain-urls", "sinebu.boun.edu.tr/*", "202307", "202610", URLS),
    ("sinebu-files", "mediastore.cc.bogazici.edu.tr/*", "202307", "202610", {**URLS, "filter": FILES}),
    ("sinebu-files-old-domain", "mediastore.cc.boun.edu.tr/*", "202307", "202610", {**URLS, "filter": FILES}),
    ("cafeteria-urls", "yemekhane.bogazici.edu.tr/*", "2019", "202610", URLS),
    ("cafeteria-old-domain-urls", "yemekhane.boun.edu.tr/*", "2019", "202610", URLS),
    ("cafeteria-monthly-versions", "yemekhane.bogazici.edu.tr/aylik-menu/*", "2019", "202610", VERSIONS),
    ("menu-pdf-versions", "boun.edu.tr/Assets/Documents/Content/Public/kampus_hayati/yemek_listesi.pdf",
     "2019", "202610", VERSIONS),
    ("menu-pdf-new-domain-versions", "bogazici.edu.tr/Assets/Documents/Content/Public/kampus_hayati/yemek_listesi.pdf",
     "2019", "202610", VERSIONS),
]
FIELDS = ["timestamp", "original", "mimetype", "statuscode", "digest", "length"]


def cdx(pattern, start, end, extra):
    params = {"url": pattern, "from": start, "to": end, "output": "json", "fl": ",".join(FIELDS), "limit": "20000"}
    params.update(extra)
    url = f"{CDX}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"User-Agent": "boun.app archive search (one-off)"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                rows = json.loads(resp.read() or b"[]")
            return url, [dict(zip(FIELDS, r)) for r in rows[1:]]  # the first row is the header
        except Exception as e:  # noqa: BLE001 (archive.org throttles; retry, then record)
            error = f"{type(e).__name__}: {e}"
            time.sleep(10 * (attempt + 1))
    raise RuntimeError(error)


def main(out):
    results = {}
    for name, pattern, start, end, extra in QUERIES:
        try:
            url, rows = cdx(pattern, start, end, extra)
            results[name] = {"query": url, "count": len(rows), "rows": rows}
            print(f"{name}: {len(rows)} captures")
        except Exception as e:  # noqa: BLE001 (one failed query must not hide the others)
            results[name] = {"pattern": pattern, "error": str(e)}
            print(f"{name}: {e}")
        time.sleep(5)
    Path(out, "wayback.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0 if any("rows" in r for r in results.values()) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
