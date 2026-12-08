# Student meal prices in the Wayback Machine

Date: 2026-12-08. Question: what did the Wayback Machine save of the
cafeteria's student meal prices from about 2000 to 2024? This follows
[2026-12-08-meal-price-history.md](2026-12-08-meal-price-history.md), which
found four dated prices in news and university reports but could not reach
web.archive.org.

## Result

Two captures of the cafeteria's front page carry a student price table.
Both agree with the dated points the app already has (job/prices_earlier.json),
breakfast included, so nothing was added to it.

| Capture (UTC) | Page | Breakfast | Lunch | Dinner | Effective date on the page |
|---|---|---|---|---|---|
| 2020-01-01 19:14 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20200101191415/https://yemekhane.boun.edu.tr/) | 2,50 ₺ | 3,75 ₺ | 3,75 ₺ | none |
| 2023-11-25 19:23 | [yemekhane.bogazici.edu.tr](https://web.archive.org/web/20231125192349/https://yemekhane.bogazici.edu.tr/) | 10,00 ₺ | 15,00 ₺ | 15,00 ₺ | none |

The table heading is "Öğrenci Yemek Fiyatları" (student meal prices), with
rows "Kahvaltı", "Öğle Yemeği" and "Akşam Yemeği". Both amounts are in
today's lira: the lira has not been redenominated since 2005, so no
conversion applies.

Each price was seen in one capture only, so a capture is an "at least by"
date, not the date of a change. Bracketed with the earlier note's sources:

- 3,75 ₺ lunch: in force from the board decision of 2018-08-08 (bianet),
  still on the page on 2020-01-01, replaced by 4,10 ₺ by 2020-02-19 (sol).
  The capture fits that order and narrows nothing new.
- 15,00 ₺ lunch: in force from 2023-09-01 (SKS 2023 annual report), still
  on the page on 2023-11-25. The capture confirms the report.
- Breakfast: 2,50 ₺ on 2020-01-01 fits the 2018-08-08 decision (bianet)
  and the 2,60 ₺ of 2020-02-19 (sol); 10,00 ₺ on 2023-11-25 fits the SKS
  2023 report's 10,00 ₺ from 2023-09-01.
- Together the 2020 capture puts the rise to 4,10 ₺ lunch and 2,60 ₺
  breakfast between 2020-01-01 and 2020-02-19.

The same box lists staff prices by salary band and a guest price (11,50 ₺
in 2020, 90,00 ₺ in 2023). This note does not use them.

Earliest year reached: the index lists cafeteria pages from 2000, and the
oldest page read was from 2009-01-05 (a menu page; see below). The oldest
price read is from 2020-01-01.

## Method

archive.org is blocked from this session, so a GitHub Actions workflow on
the branch `research/wayback-meal-prices` ran
[wayback_prices.py](2026-12-08-meal-price-wayback/wayback_prices.py) on
GitHub's runners and committed what it found. The script uses only the
Python standard library:

1. CDX index queries (`collapse=digest`, captures with status 200, 2000 to
   2024) for URL prefixes, keeping pages and documents and dropping assets.
2. One capture per URL per half year, fetched in the raw `id_` form with a
   generic User-Agent naming boun.app.
3. Text around a price (TL, YTL, ₺, lira, kuruş, or a bare "2,50" in a fee
   table) with a meal word near it, with e-mail addresses, phone numbers and
   titled names removed. No page is saved, only snippets and URLs.

Each run's listing, fetch log and snippets are under
[results/](2026-12-08-meal-price-wayback/results/), with the run's URL in
`run.txt`.

| Run | Actions run | CDX queries answered | Captures planned | Captures read | Snippets |
|---|---|---|---|---|---|
| 1 | [47992979258](https://github.com/emindeniz99/BounApp/actions/runs/47992979258) | 5 of 8 | 722 | 30 (2 more were 404) | 1, a summer school fee table, not meals |
| 2 | [47999762440](https://github.com/emindeniz99/BounApp/actions/runs/47999762440) | 5 of 6 | 572 | 29 | 0 |
| 3 | [48006702826](https://github.com/emindeniz99/BounApp/actions/runs/48006702826) | 9 of 9 | 143 | 6 (1 more never answered) | 2, the table above |

Run 2 read four captures that run 1 had read, so 61 distinct captures were
read in all.

URL prefixes asked: `yemekhane.boun.edu.tr/*`, `yemekhane.bogazici.edu.tr/*`,
`sks.boun.edu.tr/*` (covers `www.sks`), `sks.bogazici.edu.tr/*`,
`boun.edu.tr/*` and `bogazici.edu.tr/*` filtered to meal words in the URL,
`boun.edu.tr/services/*`, `bogazici.edu.tr/services/*`,
`boun.edu.tr/tr_TR/Content/Kampus_Yasami/*`, and in run 1 every subdomain of
both domains filtered to meal and fee words. Run 1's subdomain search found
research and course pages only; their URLs were removed from its listing
because they carry people's names.

## Read and no price found

- The cafeteria site's service pages, `yemek-servislerimiz` and its
  breakfast, lunch and dinner pages: captures of 2019-12 and 2020-01 on
  yemekhane.boun.edu.tr and of 2024-06 and 2024-07 on
  yemekhane.bogazici.edu.tr. Also the six `yemekhaneler/` pages (2024-02
  to 2024-07) and `yemek-hizmeti-degisikligi` (2023-09-21).
- The old SKS site `www.sks.boun.edu.tr` (ASP.NET, 2013 to 2020): its front
  page and `anasayfa.aspx?menu=33, 35, 36` and `index.aspx?menu=59, 61, 68`,
  one capture each from 2014 to 2018. All but `menu=36` hold 1,700 to 2,300
  characters of text; the CDX index holds no other content pages for this
  site.
- `sks.bogazici.edu.tr/` (2023-11-30), its yemek hizmetleri yönergesi PDF,
  and three housing and scholarship PDFs the front page links to.
- The main site's "Kampüs Yaşamı, Yemek ve Kantin" page, one capture from
  2017-06 and one from 2024-04.
- The monthly menu page `services/yemek_listesi.html` (2009-01) and the
  menu PDF `kampus_hayati/yemek_listesi.pdf` (2017-06 and 2018-07): dishes
  only.

## Not read: the next targets

The 3-run cap was reached. archive.org refused GitHub's runners after
about one request a minute (connection refused, then a timed-out
handshake), at 1.5, 6 and 35 seconds between requests alike, so a run of
48 minutes read 6 to 30 captures. These captures are in the listings and
were not read; a fourth run with the same script, a longer timeout and
these URLs first would answer most of the open questions:

1. The other front-page versions. `yemekhane.boun.edu.tr/` has 13 distinct
   captures from 2020-01-01 to 2023-09-23 and `yemekhane.bogazici.edu.tr/`
   8 from 2023-11-25 to 2024-08-01. The 2024 ones would show whether lunch
   was 20 ₺ before September 2024, and when; the 2020 to 2023 ones would
   date 4,10 ₺, 7,50 ₺ and breakfast.
2. The old main site, 2000 to 2011: `www.boun.edu.tr/campus/cafeteria/`
   (2000-08-17), `campus/repairs/kafeterya.html` (2000 and 2001),
   `services/yemek_listesi.html` (43 versions, 2005-04 to 2011-07) and its
   Excel-exported sheets `yemek_listesi_files/sheet001.html` to `sheet003`
   (2005 to 2009), `government/yemekhane_denetleme.html` (2005) and
   `government/rules/yemekbursu.pdf` (2010). The one 2009 menu page read had
   no price, but these are the only pre-2014 cafeteria pages the index
   holds.
3. `tr_TR/Content/Kampus_Yasami/KampusYemekKantin` on www.boun.edu.tr: 165
   distinct captures from 2014-10 to 2023-06. The two versions read (2017
   and 2024) had no price, so this ranks last.

## Limitations

- A capture shows the page on that day. It does not say when a price
  started, and the page states no effective date.
- The fetch plan took the first capture in each half year; a price that
  lasted less than six months between two captures could be missed even
  with every target read.
- The price search needs a currency or a fee table near a meal word. A
  table whose amounts sit far from any such word would be missed; every
  capture's text length is in `fetches.json`, so a page read with no
  snippet can be told apart from one that failed.
- The PDF reader is crude (text in Flate streams). It read text from every
  PDF here, but a PDF with CID fonts would give nothing.
- The snippets are archived web content, read with `python3 -I`, and
  checked by hand for names before this note used them; none contains one.

## Files

- [wayback_prices.py](2026-12-08-meal-price-wayback/wayback_prices.py): the
  search, as run 3 ran it.
- [workflow.yml](2026-12-08-meal-price-wayback/workflow.yml): the workflow
  that ran it on pushes to `research/wayback-meal-prices` and committed
  `results/run-N/` back to that branch. It is kept here, outside
  `.github/workflows/`, so it does not run from master; a fourth run would
  copy it back on a research branch.
- `results/run-1/` to `run-3/`: `cdx.json` (queries and candidate URLs),
  `fetches.json` (one entry per fetch), `snippets.json` (each snippet once
  with every capture that showed it), `run.txt`.
