"""Print every line of the older Boğaziçi reports that gives a meal a lira amount.

Used for the second pass (2000 to 2018) of
docs/research/2026-12-08-meal-price-history.md. report_prices.py looks for the
student price table of the 2015 to 2025 annual reports; this one reads what
came before and beside them:

- the whole-university annual reports ("İdare Faaliyet Raporu") of 2006 to
  2014, as listed at https://sgdb.bogazici.edu.tr/tr/pages/faaliyet-raporlari/3717
  (no PDF is listed for 2008);
- the Health, Culture and Sports department (SKS) reports of 2010 to 2014,
  from the "Birim Faaliyet Raporları" pages of the same site;
- the Court of Accounts (Sayıştay) audit reports on the university for 2013
  to 2024, which quote the university's replies.

On 2026-12-08 only one report gave a price: the 2017 audit report (dated
Eylül 2018), page 100 of the social facilities part, PDF page 116, where the
university's reply says students get lunch and dinner for 2,5 TL. Its PDF
page 121 also matches, with cash advances to the cafeteria, not prices. No
audit report for 2023 turned up in search, so it is not in the list.

    python3 -I older_prices.py OUT_DIR

Downloads each PDF into OUT_DIR (a new, empty directory: the files are
untrusted data), converts it with pdftotext (poppler) and prints each line
where a meal word and a lira amount stand within 60 characters, with its PDF
page. Text in the 2014 and 2015 audit reports comes out with broken Turkish
letters (Ġ, ġ, Ģ); the meal words searched for have none of them.
"""

import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

FILES = "https://mediastore.cc.bogazici.edu.tr/web/userfiles/files"
UNITS = "https://mediastore.cc.bogazici.edu.tr/web/upload/sayfalar"
AUDIT = "https://www.sayistay.gov.tr/reports/download"
REPORTS = {
    "idare-2006": f"{FILES}/2006_BU.pdf",
    "idare-2007": f"{FILES}/2007_BU.pdf",
    "idare-2009": f"{FILES}/2009%20YILI%20%C4%B0DAR%C4%B0%20FAAL%C4%B0YET%20RAPORU.pdf",
    "idare-2010": f"{FILES}/2010_BU.pdf",
    "idare-2011": f"{FILES}/GENELFAALIYETRAPORU2011_1_0.pdf",
    "idare-2012": f"{FILES}/bufaaliyetraporu2012sayfalar.pdf",
    "idare-2013": f"{FILES}/2013_faaliyet_raporu_05_10_2015_son.pdf",
    "idare-2014": f"{FILES}/b_u_2014_Idari_Faaliyet_Raporu_son_basim.pdf",
    "sks-2010": f"{UNITS}/1021-saglik-kultur-ve-spor-daire-baskanligi-20260122-164923.pdf",
    "sks-2011": f"{UNITS}/995-saglik-kultur-ve-spor-daire-baskanligi-20260122-141543.pdf",
    "sks-2012": f"{UNITS}/967-saglik-kultur-ve-spor-daire-baskanligi-20260122-105534.pdf",
    "sks-2013": f"{UNITS}/945-saglik-kultur-ve-spor-daire-baskanligi-20260122-093748.pdf",
    "sks-2014": f"{UNITS}/922-saglik-kultur-ve-spor-daire-baskanligi-20260121-161303.pdf",
    "audit-2013": f"{AUDIT}/zp1gzaNo6d-bogazici-universitesi",
    "audit-2014": f"{AUDIT}/0k2oeq4one-bogazici-universitesi",
    "audit-2015": f"{AUDIT}/xzlgX32oAZ-bogazici-universitesi",
    "audit-2016": f"{AUDIT}/ZwPoAbPgey-bogazici-universitesi",
    "audit-2017": f"{AUDIT}/835-bogazici-universitesi",
    "audit-2018": f"{AUDIT}/922-bogazici-universitesi",
    "audit-2019": f"{AUDIT}/nNrQl8KQyJ-bogazici-universitesi",
    "audit-2020": f"{AUDIT}/l3g48N3gKO-bogazici-universitesi",
    "audit-2021": f"{AUDIT}/l1QZnRAQep-bogazici-universitesi",
    "audit-2022": f"{AUDIT}/A6gVnr6gjz-bogazici-universitesi",
    "audit-2024": f"{AUDIT}/5pokKd7oDW-bogazici-universitesi",
}
MEAL = r"(?:yemek|öğün|kahvaltı|tabldot)"
LIRA = r"\d+(?:[.,]\d+)* ?(?:TL|YTL|lira)"
FOUND = re.compile(rf"{MEAL}.{{0,60}}{LIRA}|{LIRA}.{{0,60}}{MEAL}", re.IGNORECASE)


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    for name, url in REPORTS.items():
        pdf, txt = out / f"{name}.pdf", out / f"{name}.txt"
        if not pdf.exists():
            with urllib.request.urlopen(url, timeout=300) as r:
                pdf.write_bytes(r.read())
            time.sleep(1)  # one request a second to each server
        subprocess.run(["pdftotext", "-layout", str(pdf), str(txt)], check=True)
        pages = txt.read_text(encoding="utf-8", errors="replace").split("\f")
        hits = [(n, " ".join(line.split())) for n, page in enumerate(pages, 1) for line in page.splitlines() if FOUND.search(line)]
        print(f"{name}: {len(hits)} line(s)")
        for n, line in hits:
            print(f"    page {n}: {line}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
