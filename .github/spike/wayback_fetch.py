"""One-off download: the captures the wayback.py listing pointed at.

The listing found archived copies that may hold the missing data: SineBU's
program page, its program_akisi.xlsx and monthly announcements between
2023-07 and 2024-11, and the cafeteria's monthly menu page (breakfast
included) from 2019 to 2026. This saves each capture as archive.org stored
it (the id_ form, without the Wayback toolbar) to <dir>/captures/, and an
index of what came back to <dir>/captures/index.json. Nothing is imported.
"""

import json
import sys
import time
import urllib.request
from pathlib import Path

SINEBU = "https://sinebu.bogazici.edu.tr/"
OLD_SINEBU = "https://sinebu.boun.edu.tr/"
MENU = "https://yemekhane.bogazici.edu.tr/"
OLD_MENU = "https://yemekhane.boun.edu.tr/"

# (file name, capture timestamp, original URL), each taken from wayback.json.
CAPTURES = [
    ("sinebu-program-20230715.html", "20230715094404", OLD_SINEBU + "program"),
    ("sinebu-program-20231210.html", "20231210072731", SINEBU + "program"),
    ("sinebu-program-20240519.html", "20240519050905", SINEBU + "program"),
    ("sinebu-program-20240719.html", "20240719035557", SINEBU + "program"),
    ("sinebu-program-20241007.html", "20241007111936", SINEBU + "program"),
    ("sinebu-program-akisi-20240719.xlsx", "20240719040251",
     SINEBU + "sites/sinebu.boun.edu.tr/files/program_akisi.xlsx"),
    ("sinebu-arsiv-20231210.html", "20231210073503", SINEBU + "arsiv-gosterim"),
    ("sinebu-arsiv-20240728.html", "20240728224620", SINEBU + "arsiv-gosterim"),
    ("sinebu-temmuz-2023.html", "20231210062202", SINEBU + "sinebu-temmuz-2023-programi-sizlerle"),
    ("sinebu-temmuz-2023-duyuru.html", "20231210073127", SINEBU + "temmuz-2023-program-duyurusu"),
    ("sinebu-agustos-2023.html", "20231210063622", SINEBU + "sinebu-agustos-2023-programi-sizlerle"),
    ("sinebu-kasim-2024.html", "20241115161528", SINEBU + "sinebu-kasim-2024-programi-sizlerle"),
    ("sinebu-home-20240519.html", "20240519050544", SINEBU),
    ("sinebu-home-20240625.html", "20240625112011", SINEBU),
    ("sinebu-home-20240803.html", "20240803051414", SINEBU),
    ("sinebu-home-20241123.html", "20241123020816", SINEBU),
    ("menu-aylik-20190717.html", "20190717023606", OLD_MENU + "aylik-menu"),
    ("menu-aylik-2019-11.html", "20191227070741", OLD_MENU + "aylik-menu/2019-11"),
    ("menu-aylik-2020-01.html", "20191228190412", OLD_MENU + "aylik-menu/2020-01"),
    ("menu-aylik-2021-05.html", "20210801104050", OLD_MENU + "aylik-menu/2021-05"),
    ("menu-aylik-2021-07.html", "20210801113650", OLD_MENU + "aylik-menu/2021-07"),
    ("menu-aylik-2022-04.html", "20240731222452", MENU + "aylik-menu/2022-04"),
    ("menu-aylik-2022-06.html", "20240731215031", MENU + "aylik-menu/2022-06"),
    ("menu-aylik-2022-11.html", "20240810202410", MENU + "aylik-menu/2022-11"),
    ("menu-aylik-2023-01.html", "20240810081858", MENU + "aylik-menu/2023-01"),
    ("menu-aylik-20240221.html", "20240221145455", MENU + "aylik-menu"),
    ("menu-aylik-20240522.html", "20240522224235", MENU + "aylik-menu"),
    ("menu-aylik-20260818.html", "20260818073031", MENU + "aylik-menu"),
    ("menu-aylik-20261008.html", "20261008091232", MENU + "aylik-menu"),
    ("menu-kahvalti-20230529.html", "20230529044509", OLD_MENU + "kahvalti-menu"),
    ("menu-kahvalti-servis-20200102.html", "20200102081657", OLD_MENU + "yemek-servislerimiz/kahvalti"),
]


def fetch(timestamp, url):
    req = urllib.request.Request(f"https://web.archive.org/web/{timestamp}id_/{url}",
                                 headers={"User-Agent": "boun.app archive search (one-off)"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return resp.status, resp.headers.get("Content-Type", ""), resp.read()
        except Exception as e:  # noqa: BLE001 (archive.org throttles; retry, then record)
            error = f"{type(e).__name__}: {e}"
            time.sleep(10 * (attempt + 1))
    raise RuntimeError(error)


def main(out):
    folder = Path(out, "captures")
    folder.mkdir(parents=True, exist_ok=True)
    index = []
    for name, timestamp, url in CAPTURES:
        entry = {"file": name, "timestamp": timestamp, "url": url}
        try:
            status, kind, body = fetch(timestamp, url)
            Path(folder, name).write_bytes(body)
            entry.update(status=status, type=kind, bytes=len(body))
        except Exception as e:  # noqa: BLE001 (one failed capture must not hide the others)
            entry["error"] = str(e)
        print(json.dumps(entry, ensure_ascii=False))
        index.append(entry)
        time.sleep(5)
    Path(folder, "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0 if any("bytes" in e for e in index) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
