# Student meal prices in the Wayback Machine

Date: 2026-12-08. Question: what did the Wayback Machine save of the
cafeteria's student meal prices from about 2000 to 2024? This follows
[2026-12-08-meal-price-history.md](2026-12-08-meal-price-history.md), which
found four dated prices in news and university reports but could not reach
web.archive.org.

## Result

Run 5 ([below](#run-5)) read every capture the index holds of the old
main site's monthly menu page and its sheets (2005 to 2011), the 2005
cafeteria audit page and the 2010 meal scholarship PDF: 83 captures, none
with a price. No capture read in the five runs shows a student price
older than the 2020-01-01 capture below.

Run 4 ([below](#run-4)) read 19 more front-page captures, 2020-09 to
2024-08, and found one price the app lacks: breakfast 15 ₺, lunch and
dinner 20 ₺, on the page by 2024-05-22. It also read 54 captures of the
main site's "Yemek ve Kantin" page from 2014 to 2023; none shows a price.
The rest of this section covers runs 1 to 3.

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
| 4 | [48103144106](https://github.com/emindeniz99/BounApp/actions/runs/48103144106) | 11 of 16 (1 failed, 4 not asked) | 77 | 77 | 8, see [Run 4](#run-4) |
| 5 | [48139629034](https://github.com/emindeniz99/BounApp/actions/runs/48139629034) | 5 of 5 | 83 | 83 | 0, see [Run 5](#run-5) |

Run 2 read four captures that run 1 had read, so runs 1 to 3 read 61
distinct captures. Run 4 read 77 that no earlier run had read, and run 5
83 more: 221 in all.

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

The owner then approved one more run. Run 4 read targets 1 and 3 in full
and target 2 in part; what it left unread is listed at the end of its
section. Run 5 read the rest of target 2.

## Run 4

Run 4 ([48103144106](https://github.com/emindeniz99/BounApp/actions/runs/48103144106),
results in [results/run-4/](2026-12-08-meal-price-wayback/results/run-4/))
asked the CDX index only for the exact pages above, or a narrow prefix
under one of them, and kept only rows for those pages. It read them in the
owner's order of interest: the "Yemek ve Kantin" page around 2017 first,
then the cafeteria front pages, then the 2000 to 2011 pages. It waited 60
seconds between requests. archive.org refused 13 of the 77 page requests
once and answered each on the retry two minutes later, so every planned
capture was read, in 118 minutes.

### Student prices found

All on the cafeteria's front page, in the same "Öğrenci Yemek Fiyatları"
box runs 1 to 3 found. No capture states an effective date.

| Capture (UTC) | Page | Breakfast | Lunch | Dinner |
|---|---|---|---|---|
| 2020-09-25 21:46 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20200925214647/https://yemekhane.boun.edu.tr/) | 2,60 ₺ | 4,10 ₺ | 4,10 ₺ |
| 2021-08-01 10:01 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20210801100134/https://yemekhane.boun.edu.tr/) | 2,60 ₺ | 4,10 ₺ | 4,10 ₺ |
| 2021-11-29 22:02 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20211129220248/https://yemekhane.boun.edu.tr/) | 2,60 ₺ | 4,10 ₺ | 4,10 ₺ |
| 2022-03-07 17:31 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20220307173124/https://yemekhane.boun.edu.tr/) | 2,60 ₺ | 4,10 ₺ | 4,10 ₺ |
| 2022-05-24 08:26 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20220524082619/https://yemekhane.boun.edu.tr/) | 2,60 ₺ | 4,10 ₺ | 4,10 ₺ |
| 2022-10-05 14:25 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20221005142514/https://yemekhane.boun.edu.tr/) | 5,00 ₺ | 7,50 ₺ | 7,50 ₺ |
| 2023-02-07 07:29 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20230207072902/https://yemekhane.boun.edu.tr/) | 5,00 ₺ | 7,50 ₺ | 7,50 ₺ |
| 2023-05-29 04:40 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20230529044028/https://yemekhane.boun.edu.tr/) | 5,00 ₺ | 7,50 ₺ | 7,50 ₺ |
| 2023-06-14 17:43 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20230614174349/https://yemekhane.boun.edu.tr/) | 5,00 ₺ | 7,50 ₺ | 7,50 ₺ |
| 2023-09-02 11:05 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20230902110538/https://yemekhane.boun.edu.tr/) | 10,00 ₺ | 15,00 ₺ | 15,00 ₺ |
| 2023-09-21 23:40 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20230921234007/https://yemekhane.boun.edu.tr/) | 10,00 ₺ | 15,00 ₺ | 15,00 ₺ |
| 2023-09-23 09:41 | [yemekhane.boun.edu.tr](https://web.archive.org/web/20230923094112/https://yemekhane.boun.edu.tr/) | 10,00 ₺ | 15,00 ₺ | 15,00 ₺ |
| 2024-05-22 23:51 | [yemekhane.bogazici.edu.tr](https://web.archive.org/web/20240522235114/https://yemekhane.bogazici.edu.tr/) | 15,00 ₺ | 20,00 ₺ | 20,00 ₺ |
| 2024-05-23 06:09 | [yemekhane.bogazici.edu.tr](https://web.archive.org/web/20240523060906/https://yemekhane.bogazici.edu.tr/) | 15,00 ₺ | 20,00 ₺ | 20,00 ₺ |
| 2024-06-06 18:59 | [yemekhane.bogazici.edu.tr](https://web.archive.org/web/20240606185958/https://yemekhane.bogazici.edu.tr/) | 15,00 ₺ | 20,00 ₺ | 20,00 ₺ |
| 2024-06-07 12:05 | [yemekhane.bogazici.edu.tr](https://web.archive.org/web/20240607120535/https://yemekhane.bogazici.edu.tr/) | 15,00 ₺ | 20,00 ₺ | 20,00 ₺ |
| 2024-06-15 11:32 | [yemekhane.bogazici.edu.tr](https://web.archive.org/web/20240615113257/https://yemekhane.bogazici.edu.tr/) | 15,00 ₺ | 20,00 ₺ | 20,00 ₺ |
| 2024-07-09 14:45 | [yemekhane.bogazici.edu.tr](https://web.archive.org/web/20240709144538/https://yemekhane.bogazici.edu.tr/) | 15,00 ₺ | 20,00 ₺ | 20,00 ₺ |
| 2024-08-01 00:29 | [yemekhane.bogazici.edu.tr](https://web.archive.org/web/20240801002905/https://yemekhane.bogazici.edu.tr/) | 15,00 ₺ | 20,00 ₺ | 20,00 ₺ |

The box also lists staff prices by salary band and a guest price, which
change at the same captures. This note does not use them.

### How they fit job/prices_earlier.json

- 2,60 ₺ and 4,10 ₺ (sol, published 2020-02-19): on the page from
  2020-09-25 to 2022-05-24, the last capture before the rise.
- 5 ₺ and 7,50 ₺ (sol, from 2022-09-01): on the page from 2022-10-05 to
  2023-06-14.
- 10 ₺ and 15 ₺ (SKS 2023 report, from 2023-09-01): on the page by
  2023-09-02, the day after the report's date, and still on 2023-11-25
  (run 3).
- 15 ₺ breakfast and 20 ₺ lunch and dinner: not in the file. The index
  lists no other version of the front page between 2023-11-25 (15 ₺ lunch)
  and 2024-05-22 (20 ₺), so the rise came between those days. CDX
  `collapse=digest` hides a capture whose content equals the one before
  it, so an unchanged capture inside that gap would not show. The 30 ₺
  announcement (6702) starts 2024-09-01; the page still showed 20 ₺ on
  2024-08-01. This dates the 20 ₺ that ari24 reported ("20 ₺'den 30 ₺'ye")
  with no date, and fits the ÖTK post's "2024 yılının başında".

Every other capture agrees with the file, so 20 ₺ is the one new point:
a "by 2024-05-22" date for all three meals.

### Read and no price found

- The main site's "Kampüs Yaşamı, Yemek ve Kantin" page: 54 captures, one
  per quarter from 2014-10-18 to 2019-10-04, one per half year from
  2020-01-13 to 2023-12-01, and 25 more from 2016 to 2018, at most one a
  month (tr_TR and tr-TR, www.boun.edu.tr and www.bogazici.edu.tr). Each
  holds 14,000 to 17,300 characters of text (the 2021-01-08 capture 6,452), and none
  holds an amount with a currency. The page did not carry the prices in
  2017.
- `www.boun.edu.tr/campus/cafeteria/` (2000-08-17) and the `menu.gif` it
  links (2000-09-01, an image).
- `campus/repairs/kafeterya.html` (2000-09-01 and 2001-11-20), 953
  characters each.

### Asked and not read

- An English version of the "Yemek ve Kantin" page. Prefix queries for
  `en_US/Content/` and `en-US/Content/` on both domains, kept to URLs with a
  meal word, found no rows on three; the fourth (`bogazici.edu.tr/en-US`)
  was refused, then answered 503 twice. An English page with no meal word in its URL
  would not show.
- `services/yemek_listesi.html` (2005 to 2011), its
  `yemek_listesi_files/sheet00N` pages, `government/yemekhane_denetleme.html`
  and `government/rules/yemekbursu.pdf`. archive.org refused the CDX index
  at least once on 9 of the 12 queries before them, and the retries used up the 40
  minutes the script gave the index, so these four were never asked. That
  cap was this run's mistake: the job ended after 160 minutes, with 180 of
  its 340 unused.

Run 5 asked all of these.

## Run 5

Run 5 ([48139629034](https://github.com/emindeniz99/BounApp/actions/runs/48139629034),
results in [results/run-5/](2026-12-08-meal-price-wayback/results/run-5/))
asked the CDX index only for the four pages run 4 left unasked and for the
English prefix that answered 503, and kept only rows for those pages. This
time the index could take up to 240 minutes: each query was asked in turn,
and after a round with refusals the unanswered ones were asked again after
2, then 4 minutes (the wait doubles up to 15). It needed 18 minutes. Four
queries answered on the first ask; the sheet prefix answered 503 twice and
then answered. The script then read one capture of each page per year, then
every other capture, 60 seconds apart. archive.org refused none of the 83
requests, and all were read in 128 minutes.

### Read and no price found

- `www.boun.edu.tr/services/yemek_listesi.html`: all 43 distinct captures,
  2005-04-07 to 2011-07-10, on boun.edu.tr with and without `www.`. 25 of
  them hold under 200 characters of text: to 2008-10 (and once in 2009-03)
  the page was a frameset that loads the sheets below, and the 2006-08-25
  and 2011-07-10 captures are near-empty. The other 18, from 2008-12-05 to
  2011-06-23, hold the menu itself, 2,200 to 48,000 characters.
- Its sheets, `yemek_listesi_files/sheet001`, `sheet002` and `sheet003`
  (`.htm` and `.html`): all 37 captures, 2005-04-07 to 2009-03-06, 86 to
  9,900 characters each.
- `www.boun.edu.tr/government/yemekhane_denetleme.html`: both captures,
  2005-02-28 and 2005-04-07, about 2,200 characters each.
- `boun.edu.tr/government/rules/yemekbursu.pdf`: the one capture,
  2010-11-20. The PDF reader got 624 characters of text from its 72 KB, so
  part of it may be unread (see [Limitations](#limitations)).

None of these holds an amount with a currency, or a bare "2,50" amount
next to a meal word with a fee word in the same table. The script keeps no
page text, so this rests on its price search alone (see
[Limitations](#limitations)).

### Asked and found nothing

- `bogazici.edu.tr/en-US/Content/`, kept to URLs with a meal word: answered
  with no rows. With run 4's three empty answers, none of the four English
  prefixes holds a page with a meal word in its URL.

### Asked and not read

Nothing. Every capture of every target was read.

### Names check

The run kept no snippet, and its `cdx.json` and `fetches.json` list only
the target URLs above, so the committed results hold no names, e-mail
addresses or phone numbers. Nothing was removed.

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
  PDF here, but a PDF with CID fonts would give nothing, and run 5 got
  only 624 characters from the 72 KB `yemekbursu.pdf`.
- The snippets are archived web content, read with `python3 -I`, and
  checked by hand for names before this note used them; none contains one.

## Files

- [wayback_prices.py](2026-12-08-meal-price-wayback/wayback_prices.py): the
  search, as run 5 ran it. Run 4 ran the version in commit 9829cbc, runs 1
  to 3 the version in commit 077a3a8.
- [workflow.yml](2026-12-08-meal-price-wayback/workflow.yml): the workflow
  that ran runs 1 to 3 on pushes to `research/wayback-meal-prices` and
  committed `results/run-N/` back to that branch.
- [workflow-4.yml](2026-12-08-meal-price-wayback/workflow-4.yml): run 4's
  workflow, from the branch `research/wayback-meal-prices-4`, with a
  340-minute job that writes `results/run-4/`.
- [workflow-5.yml](2026-12-08-meal-price-wayback/workflow-5.yml): run 5's
  workflow, from the branch `research/wayback-meal-prices-5`, the same job
  writing `results/run-5/`. All three workflows are kept here, outside
  `.github/workflows/`, so they do not run from master.
- `results/run-1/` to `run-5/`: `cdx.json` (queries and candidate URLs;
  runs 4 and 5 list every capture of each target page), `fetches.json` (one
  entry per fetch), `snippets.json` (each snippet once with every capture
  that showed it), `run.txt`.
