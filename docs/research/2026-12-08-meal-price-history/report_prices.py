"""Print the student meal price table of each Boğaziçi annual report, if it has one.

Used for docs/research/2026-12-08-meal-price-history.md. The university's
Strategy Development office lists the annual reports per year at
https://sgdb.bogazici.edu.tr/tr/pages/faaliyet-raporlari/3717: one report for
the whole university ("İdare Faaliyet Raporu") and one per unit, of which the
Health, Culture and Sports department (SKS) runs the cafeterias. On
2026-12-08 only the 2023 reports carried a student price table.

    python3 -I report_prices.py OUT_DIR

Downloads each PDF into OUT_DIR (a new, empty directory: the files are
untrusted data), converts it with pdftotext (poppler) and prints the lines
around "Öğrenci Yemek Ücret" with the PDF page they are on.
"""

import subprocess
import sys
import time
import urllib.request
from pathlib import Path

MEDIA = "https://mediastore.cc.bogazici.edu.tr/web"
REPORTS = {
    "sks-2015": f"{MEDIA}/upload/sayfalar/895-saglik-kultur-ve-spor-daire-baskanligi-20260120-130723.pdf",
    "sks-2016": f"{MEDIA}/upload/sayfalar/874-saglik-kultur-ve-spor-daire-baskanligi-20260120-103357.pdf",
    "sks-2017": f"{MEDIA}/upload/sayfalar/842-saglik-kultur-ve-spor-daire-baskanligi-20260116-110413.pdf",
    "sks-2018": f"{MEDIA}/upload/sayfalar/818-saglik-kultur-ve-spor-daire-baskanligi-20260116-101015.pdf",
    "sks-2019": f"{MEDIA}/upload/sayfalar/794-saglik-kultur-ve-spor-daire-baskanligi-20260115-165432.pdf",
    "sks-2020": f"{MEDIA}/upload/sayfalar/770-saglik-kultur-ve-spor-daire-baskanligi-20260115-162348.pdf",
    "sks-2021": f"{MEDIA}/upload/sayfalar/747-saglik-kultur-ve-spor-daire-baskanligi-20260115-142752.pdf",
    "sks-2022": f"{MEDIA}/upload/sayfalar/595-saglik-kultur-ve-spor-daire-baskanligi-20260112-132119.pdf",
    "sks-2023": f"{MEDIA}/upload/sayfalar/570-saglik-kultur-ve-spor-daire-baskanligi-20260112-100819.pdf",
    "sks-2024": f"{MEDIA}/upload/sayfalar/545-saglik-kultur-ve-spor-daire-baskanligi-20260109-144950.pdf",
    "sks-2025": f"{MEDIA}/upload/sayfalar/1526-saglik-kultur-ve-spor-daire-baskanligi-20260227-161845.pdf",
    "idare-2015": f"{MEDIA}/userfiles/files/2015_BU_IDARE_FAALIYET_RAPORU_25_02_2017_matbaa_0.pdf",
    "idare-2016": f"{MEDIA}/userfiles/files/2016_BU_IDARE_FAALIYET_RAPORU_09_10_2017.pdf",
    "idare-2017": f"{MEDIA}/userfiles/files/821-2017-yili-faaliyet-raporu-20260116-103354.pdf",
    "idare-2018": f"{MEDIA}/userfiles/files/797-2018-bogazici-universitesi-idare-faaliyet-rap-20260115-170135.pdf",
    "idare-2019": f"{MEDIA}/userfiles/files/773-2019-bogazici-universitesi-idare-faaliyet-rap-20260115-163525.pdf",
    "idare-2020": f"{MEDIA}/userfiles/files/750-2020-bogazici-universitesi-idare-faaliyet-rap-20260115-144814.pdf",
    "idare-2021": f"{MEDIA}/userfiles/files/2021_bogazici_universitesi_faaliyet_raporu_1_1.pdf",
    "idare-2022": f"{MEDIA}/userfiles/files/2022_yili_bogazici_universitesi_idare_faaliyet_raporu.pdf",
    "idare-2023": f"{MEDIA}/userfiles/files/2023_bu_idare_faaliyet_raporu_vol24_web_14_05_2024_.pdf",
    "idare-2024": f"{MEDIA}/userfiles/files/2024_bu_idare_faaliyet_raporu.pdf",
}
MARK = "Öğrenci Yemek Ücret"


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    for name, url in REPORTS.items():
        pdf, txt = out / f"{name}.pdf", out / f"{name}.txt"
        if not pdf.exists():
            with urllib.request.urlopen(url, timeout=300) as r:
                pdf.write_bytes(r.read())
            time.sleep(1)  # one request a second to the university's server
        subprocess.run(["pdftotext", "-layout", str(pdf), str(txt)], check=True)
        text = txt.read_text(encoding="utf-8", errors="replace")
        at = text.find(MARK)
        if at < 0:
            print(f"{name}: no student price table")
            continue
        page = text[:at].count("\f") + 1
        lines = text[at:].splitlines()[:12]
        print(f"{name}: page {page}", *("    " + line.rstrip() for line in lines if line.strip()), sep="\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
