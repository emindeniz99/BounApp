---
version: alpha
name: boun.app
description: Modern, refined. A calm campus helper on a phone; one deep blue card says what is served now, and white cards list the rest.
colors:
  primary: "{colors.accent}"
  bg: "#F5F6FA"
  bg-dark: "#070B14"
  surface: "#FFFFFF"
  surface-dark: "#0F1522"
  surface-2: "#EDF0F6"
  surface-2-dark: "#182033"
  fg: "#0B1426"
  fg-dark: "#EAF0FA"
  muted: "#4A5568"
  muted-dark: "#A3AFC2"
  faint: "#8A94A6"
  faint-dark: "#6E7A90"
  accent: "#1346B0"
  accent-dark: "#8DB0FF"
  accent-soft: "#E4EBFA"
  accent-soft-dark: "#1A2A4D"
  on-accent: "#FFFFFF"
  on-accent-dark: "#071022"
  line: "#E4E8F0"
  line-dark: "#1E2838"
  hero: "#0F2E73"
  hero-dark: "#13265A"
  hero-fg: "#FFFFFF"
  hero-muted: "#C6D2EE"
  hero-muted-dark: "#BBC8E6"
  hero-ok: "#5EE9B5"
  chart: "#1346B0"
  chart-dark: "#749BF2"
typography:
  wordmark:
    fontFamily: Inter
    fontSize: 1.1875rem
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: -0.03em
  display:
    fontFamily: Inter
    fontSize: 2.125rem
    fontWeight: 750
    lineHeight: 1
    letterSpacing: -0.04em
  headline-lg:
    fontFamily: Inter
    fontSize: 1.875rem
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: -0.035em
  headline-md:
    fontFamily: Inter
    fontSize: 1.75rem
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: -0.035em
  stat:
    fontFamily: Inter
    fontSize: 2rem
    fontWeight: 800
    lineHeight: 1
    letterSpacing: -0.05em
  stat-sm:
    fontFamily: Inter
    fontSize: 1.375rem
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: -0.03em
  title-lg:
    fontFamily: Inter
    fontSize: 1.5rem
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: -0.03em
  title-md:
    fontFamily: Inter
    fontSize: 1.25rem
    fontWeight: 750
    lineHeight: 1.25
    letterSpacing: -0.025em
  body-lg:
    fontFamily: Inter
    fontSize: 1rem
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: -0.015em
  body-md:
    fontFamily: Inter
    fontSize: 0.9375rem
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: -0.011em
  label-md:
    fontFamily: Inter
    fontSize: 0.875rem
    fontWeight: 650
    lineHeight: 1.35
    letterSpacing: -0.011em
  label-sm:
    fontFamily: Inter
    fontSize: 0.8125rem
    fontWeight: 650
    lineHeight: 1.35
    letterSpacing: -0.011em
  caption:
    fontFamily: Inter
    fontSize: 0.75rem
    fontWeight: 650
    lineHeight: 1.35
    letterSpacing: 0em
  overline:
    fontFamily: Inter
    fontSize: 0.75rem
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: 0.07em
  badge:
    fontFamily: Inter
    fontSize: 0.6875rem
    fontWeight: 750
    lineHeight: 1.2
    letterSpacing: 0.02em
rounded:
  xs: 3px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  sheet: 28px
  full: 9999px
spacing:
  "0.5": 2px
  "1": 4px
  "1.5": 6px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "8": 32px
components:
  page:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.fg}"
  page-dark:
    backgroundColor: "{colors.bg-dark}"
    textColor: "{colors.fg-dark}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.xl}"
  card-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.fg-dark}"
  card-secondary-text:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
  card-secondary-text-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.muted-dark}"
  hero:
    backgroundColor: "{colors.hero}"
    textColor: "{colors.hero-fg}"
    rounded: "{rounded.2xl}"
  hero-dark:
    backgroundColor: "{colors.hero-dark}"
    textColor: "{colors.hero-fg}"
  hero-secondary-text:
    backgroundColor: "{colors.hero}"
    textColor: "{colors.hero-muted}"
  hero-secondary-text-dark:
    backgroundColor: "{colors.hero-dark}"
    textColor: "{colors.hero-muted-dark}"
  chip-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.full}"
    height: 34px
  chip-selected-dark:
    backgroundColor: "{colors.accent-dark}"
    textColor: "{colors.on-accent-dark}"
  chip:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.fg}"
    rounded: "{rounded.full}"
    height: 34px
  chip-dark:
    backgroundColor: "{colors.surface-2-dark}"
    textColor: "{colors.fg-dark}"
  badge:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    typography: "{typography.badge}"
    rounded: "{rounded.sm}"
  badge-dark:
    backgroundColor: "{colors.accent-soft-dark}"
    textColor: "{colors.accent-dark}"
  hint:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.muted}"
    rounded: "{rounded.md}"
  hint-dark:
    backgroundColor: "{colors.surface-2-dark}"
    textColor: "{colors.muted-dark}"
  icon-tile:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.md}"
    size: 38px
  icon-tile-dark:
    backgroundColor: "{colors.accent-soft-dark}"
    textColor: "{colors.accent-dark}"
  sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.sheet}"
  sheet-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.fg-dark}"
  chevron:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.faint}"
  chevron-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.faint-dark}"
  divider:
    backgroundColor: "{colors.line}"
  divider-dark:
    backgroundColor: "{colors.line-dark}"
  open-dot:
    backgroundColor: "{colors.hero-ok}"
    size: 8px
  bar:
    backgroundColor: "{colors.chart}"
    rounded: "{rounded.xs}"
  bar-dark:
    backgroundColor: "{colors.chart-dark}"
    rounded: "{rounded.xs}"
---

## Overview

boun.app v2, direction B+ of the design canvas ("Modern, refined"). A
student opens it between classes and wants one answer: what is served now,
here. The deep blue hero card gives it: the meal, its window, the time left
and a progress bar. Everything else sits on white cards on a pale grey page,
so the hero stays the only loud thing on the screen.

The look follows the phone's light or dark setting unless the student picks
one; the choice stays on the phone.

## Colors

Each colour has a light value and, where it differs, a `-dark` value. The
app uses them as semantic tokens: code names `bg`, never a hex value.

- `accent` is the single brand colour: links, the selected chip, badges and
  icon tiles. Nothing else is blue except the hero.
- `hero` is darker than `accent` so white text on it reads at a glance
  (12.7:1 light, 14.5:1 dark).
- `muted` is for secondary text; it keeps at least 6.6:1 on `surface`,
  `surface-2` and `bg` in both modes. `faint` is for icons only (chevrons),
  never text: 3.1:1 on white is enough for a non-text mark, not for words.
- `chart` fills the bars of the Menü tab's statistics. In light mode it is
  the accent; in dark mode the accent is too light for a chart mark, so
  `chart-dark` is one step darker (OKLCH L 0.69, inside the 0.48-0.70
  band the dataviz palette validator asks of a mark on a dark surface).
- `hero-ok` is the "open now" dot. It is the same in both modes.
- Two colours have no hex form, so they live only in the token module
  (`src/design/tokens.ts`): `hero-track`, white at 18% (16% dark) behind the
  progress bar, and `scrim`, behind the dish sheet (ink at 42%, black at 60%
  dark).

## Typography

Inter, served from boun.app (variable font, Latin and Latin Extended for
Turkish), with `cv11` (single-storey a) on. Headings use tight negative
tracking; small labels open up. Numbers that change in place (time left,
countdowns, times) use tabular figures.

Sizes are in `rem`: 1rem is the text size set in the student's browser, 16px
unless changed, so the text grows with it (WCAG 1.4.4). Icons and spacing
stay in px. A width that holds text (a date column, a time) is in `rem` too,
and a box around text has a minimum height, not a fixed one.

`overline` is set in capitals by the component, not in the text.

## Layout

A single column, 16px from the screen edges, on a 4px grid (`spacing`). The
bottom tab bar holds four tabs: Bugün, Menü, Kampüs, Daha. Touch targets are
at least 44px; list rows are at least 54px.

On a wide screen the column stays phone-wide (30rem max, 480px at the usual
text size) and centred.

Nothing moves once it shows. A part whose height only its file tells holds
back what comes after it (`hold` in ui/Load.tsx, at most 2.5 s); a line or a
button that comes later has its room from the start.

Every screen holds at twice the usual text size, down to a 320px phone:
nothing cut, overlapping or past the sides. Where a row made for a phone no
longer fits, the `largeText` condition (`panda.config.ts`) stacks it: tiles
and countdowns in one column, a date above its title, "Takvime ekle" under
its heading, the hours table with each meal's name above its two times. It
never applies at the usual size.

## Elevation & Depth

Light mode lifts cards with one soft shadow (a 1px contact shadow plus a
16px blur, both ink at 5-6%); it lives in the token module. Dark mode drops
shadows: the surface colours separate the layers. The dish sheet slides up
over a scrim.

## Shapes

Large radii, growing with the element: badges 8px, chips and icon tiles
12px, tiles 16px, cards 20px, the hero 24px, the sheet's top corners 28px.
Pills (chips, the campus button, the active tab) are fully round.

## Components

- `hero`: the serving-now card. Overline "Şimdi" or "Sonra" with the open
  dot, the window on the right, the meal name in `headline-lg`, the time
  left in `display`, a 6px progress bar. It counts down only to a meal with
  a published menu. Without one it takes the quiet form it has after the
  day's last meal: the fact in `title-lg` ("Akşam menüsü yayımlanmadı",
  "Bugün için menü yok", "Bugünün menüsü henüz yayımlanmadı"), then in
  `label-md` `hero-muted` the meal's usual hours and the next meal that has
  a menu ("Sıradaki menü: yarın öğle, 11:30"), whose list opens below. It
  never says "kapalı": a missing menu does not prove that, nor does a public
  holiday, since most of them had a menu. Until the day's file arrives, and
  offline, the usual hours stand. Kampüs's status line follows the same rule.
- `card`: a white list card. Rows are buttons that open the dish sheet. In
  a meal's list each row ends in a round "+" that puts the dish on the tray
  (a check, on `accent`, once it is there).
- `icon-tile`: the 38px category icon at the start of a dish row; a knife and
  fork when the category is missing or not one the app knows.
- `badge`: "Yeni" on a dish first served today.
- `chip` / `chip-selected`: the filters and the Menü tab's choices (this
  year or since 2019, a category).
- `hint`: a quiet note in a tinted box (offline, the filter note, a day
  without a menu). A day after the last published menu says "Henüz
  yayımlanmadı"; a past day, or one the published menus pass over, says "Bu
  gün için menü yok". Offline, Bugün shows one such note for all of its
  parts, and its button retries them all.
- Meal list: one list per meal, no menu-type tabs. The standard dishes come
  once, in the university's order. Where the vegan menu (vegetarian before
  2026-10-26) serves another dish, it sits under the dish it replaces as a
  sub row inside the same list item: indented to the name column (50px), a
  16px leaf in `accent`, "Vegan: " in `accent` then the name in `label-md`,
  its kcal under it, and its own 44px "+". A dish on both menus (only when
  the university repeats the shared dishes in the vegan list) carries a 15px
  `accent` leaf after its name, labelled "Vegan menüde de var" for screen
  readers; when the vegan list holds only the replacement, nothing else is
  marked. A dish is the same on both menus by its name, not its number (the
  university gives one dish two). A vegan dish replaces a standard one only
  when both fill the same slot: same category, and the same name once
  "Etli", "Zy." and the like are set aside, or the one main course each
  menu has to itself. A vegan dish that replaces nothing is a row of its
  own after its category, with the 15px leaf and "Vegan menüde" before its
  category and kcal. A favorite, main or sub row, carries a filled 14px
  heart in `accent` after its name (after the leaf, if any), labelled
  "Favorilerde" for screen readers, as on the photo tiles; other rows keep
  no space for it. The leaf and the heart follow the name's last word,
  never alone on a line.
- Ingredient warning: on a dish the university labels vegan, when its own
  list names an animal product, a `label-sm` line in `fg` with a warning
  triangle: "İçindekilerde süt ürünü, yumurta var" (for a vegetarian label,
  only meat and fish count). It comes from a reviewed table of ingredient
  names (`src/lib/animal.ts`), never from a substring.
- "Vegan yiyorum": a switch in the settings card, styled as the campus
  switch. When on, the vegan dish leads its item and the standard dish is the
  sub row ("Standart: " and its category icon in `muted`). A standard dish
  the vegan menu leaves out is dimmed like a filtered dish, with "Vegan
  menüde yok" as its reason; only when the vegan list repeats the shared
  dishes, since otherwise nobody knows.
- Take-away: always shown under the meal's card, an overline heading
  ("Paket menü") over a second card with the same rows. Not folded: people
  pick from it, so it must be seen.
- Photo view: an open meal shows its dishes as a list (the default) or as
  photo tiles, by a toggle in the meal's heading row after "Filtre": a 32px
  circle with an image icon in `accent`, on `accent-soft` when on, a 44px
  tap target. Where the heading leaves them no room (320px, or a filter
  on), "Filtre", the toggle and "Tüm menü" take a line of their own at the
  right; the heading never breaks in two for them. One choice for every meal on Bugün and Menü, kept on the
  phone. The list stays the default: it shows a meal on one screen, and the
  tiles cost data and show placeholders where no photo exists yet. The
  tiles sit two to a row, 12px apart, each a `card` with tile radius 16px:
  a 3:2 frame (fixed, so nothing moves when a photo arrives) with the
  dish's photo cropped to fill it, then the name in `label-md` and the
  category and kcal (or the filter's reason) as in the list. Leaf and a
  filled heart for a favorite follow the name's last word, never alone on
  a line; "Yeni" sits under the name. The tray's "+" sits on the frame's
  corner, its 30px circle on `surface` so it reads on any photo. The dish
  the other menu serves in its place is the tile's last row, as the
  list's sub row: the leaf (or the category icon) and "Vegan: " in the
  text, in `label-sm`, the heart for a favorite after the name's last word,
  and its own "+". A dish without a photo gets an
  `accent-soft` frame with its category icon (30px, `accent`); a dimmed dish
  a `surface-2` frame with a `muted` icon, or its photo in grey. Photos
  load lazily as 480px copies (`public/photos/thumb/`, made by
  `scripts/thumbs.py`), sharp at half a 390px screen on a 2.75x display at
  about 40% of the full photo's bytes. Over the tiles, a `caption` `muted`
  line says the photos are examples and that a tap shows the
  photographer and licence. Take-away and closed meals work as in the
  list.
- Closed meal: a `card` button, at least 54px tall: the meal's name in
  `body-lg`, its hours on the right in `label-sm` `muted` with tabular
  figures (on Bugün, where hours are shown), a `chevron` pointing down, and
  under the name what sets the meal apart in `label-md` `muted` at weight
  500, the dishes joined by " · " ("Puf Börek · Açma · Menemen"). A second
  line, not parentheses after the name: in parentheses the names wrapped
  under the meal's name and pushed the hours down (screenshots, 2026-12-07).
  English names drop their explanation ("Pişi (fried dough)" is "Pişi").
  The line comes from a rule over the published menus
  (`src/lib/highlights.ts`): breakfast names its rare hot dishes, pastries
  and sweets, never a staple, cheese or olive; lunch and dinner name the
  main course, a rare dessert or other extra, then the soup if there is
  room. With nothing to name, or offline, the line is left out; a meal
  without a menu says "Bu gün için menü yok" there. A tap opens
  the meal's list, whose heading then carries the chevron pointing up and
  closes it again. Bugün lists every meal of the day in order with the one
  served now or next open; Menü's day view closes breakfast, which is
  mostly the same every day. Nothing is remembered between visits.
- Day strip: Menü's 14 days, each a 48 by 56px tile on `surface`, the
  picked one on `accent`, today's text in `accent`. A day with a favorite on
  its menu has a filled 10px heart in `accent` (`on-accent` on the picked
  day) to the right of the number; screen readers hear "Menüde favoriniz
  var" after the date. It reads `all.json`, which the closed breakfast's
  line already loads, never a day file per tile, and a student without
  favorites downloads nothing for it.
- `bar`: a statistics bar, one colour for every bar (one series), rounded
  at its end and square at its baseline, at most 24px thick.
- `sheet`: the dish sheet, with kcal and times-served tiles, allergen and
  ingredient chips, and three actions. The close button of this and the film
  sheet ends the header row and stays at the sheet's top once that row has
  scrolled away.
- Dish photo: at the top of the sheet when the dish has one, a 3:2 frame
  (fixed, so nothing moves when the photo arrives) with tile radius 16px on
  `surface-2`, the photo cropped to fill it. A "Temsilî görsel" overline
  sits on the photo in a small `surface` box (radius 8px), so it reads on any
  photo; under it, the credit in `caption` `muted`: "Fotoğraf: author,
  licence · Wikimedia Commons" (or Flickr, Pexels, Unsplash, Pixabay), linking to the photo's page. A dish without
  a photo gets no frame and no gap. Daha's "Fotoğraflar" lists every photo
  with its author and licence.
- Film sheet: the same `sheet` as the dish's, opened from any SineBU
  screening row (Kampüs's program, Bugün's "SineBU bugün"). Each screening
  is a 44px row button ending in a `chevron`. The header: the poster when
  TMDB has one, a 96px 2:3 frame with radius 12px on `surface-2` beside the
  text (no frame and no gap without one, or when it fails); "SineBU" in
  `overline`; the Turkish title in `title-lg`, the original title under it
  in `label-md` `muted`; then year, director and runtime, and the genres, in
  `label-sm` `muted`. The overview follows in `body-md`, marked with its
  language when it is not the reader's. "Gösterimler" lists the film's days
  on a `surface-2` tile, one 44px row per day with its times in tabular
  figures; a past day is `muted`, today has the `badge`. The links sit in
  the dish sheet's two-column grid of 48px buttons on `surface-2`: Google
  always, IMDb, Letterboxd and TMDB when their ids are known. A `caption`
  `muted` line names where the facts come from (SineBU, Wikidata, TMDB).
  Daha credits TMDB, as its terms ask, once any TMDB data is shown.
  A day in another year shows its year. A screening the program marks (a
  "Başka Çarşamba" slot, a talk) carries the program's words under the
  date in `label-sm` `muted`. A screening still to come shows its time as
  a 30px pill on `surface`, `accent` text with a calendar-plus icon (a 44px
  tap target), opening the calendar menu for that one screening.
- Calendar menu: the campus picker's popup (`surface`, radius 12px, a
  `caption` `muted` heading), above the sheet. Every calendar on Kampüs
  works the same way. The academic calendar's, SineBU's and Etkinlikler's
  headings end in "Takvime ekle" (`accent`, calendar-plus icon), which
  subscribes to that section's feed: Google Calendar, Apple (webcal),
  Outlook.com, the .ics file, copy the link. Each item still to start (an
  academic date, a screening, an event) can be added on its own: Google
  Calendar, or an .ics file made on the phone (works offline). In a list
  row that is a round 44px button at the row's end, a 30px `surface-2`
  tile with an `accent` calendar-plus, as a meal row's "+"; the row's text
  stays the link to the official page. A date or event under way or past
  has no button. Etkinlikler's link to the whole university calendar is a
  `surface-2` pill under the list, as SineBU's archive.
- SineBU archive: Kampüs's view `?view=sinebu`, opened from a `surface-2`
  pill under the program ("Arşiv"). A back link in `accent`, the title in
  `headline-md`, a search field as Menü's, a `caption` with the counts.
  Months newest first: the month in `title-md` with its counts in
  `caption`, then a `card` of films (title, screenings and days). Months
  between two programs with no file are one `hint` with a question mark:
  not known, never "no films".
- SineBU history: Kampüs's view `?view=sinebu-history`, opened from a
  `surface-2` pill under the archive pill and from one in the archive. The
  back link, the title in `headline-md`, then four stat cards in two
  columns (films, screenings, seasons, years; the label in `caption`
  `muted`, the number in `stat` with proportional figures) and a `caption`
  naming the months counted and the years with no program. "Yıl yıl" is a
  `card` with one `bar` column per year, films shown that year, the value
  on the tallest column and on the picked one only. A year with no program
  has no column but a `muted` "?": unknown, never zero. Under each year its
  count of months with a program. A tap, hover or focus picks a year (a
  `surface-2` band behind it) and the line under the chart gives its films,
  screenings, months and, this year, the screenings still to come; a
  hidden table repeats the data. The directors with two films or more are
  a ranked `card` list: the rank in `body-lg` `muted`, the name, the counts
  in `label-sm` `muted`, and their films as 72px poster thumbnails with the
  title under them. Every film follows as a grid of three poster cards per
  row under the year it was first shown: a 2:3 frame with radius 12px on
  `surface-2` (fixed, so nothing moves while the poster loads lazily, at
  TMDB's 185px size), the title in `label-sm` bold, the original title and
  "year · director" in `caption` `muted`. A film without a poster gets a
  typographic card in the same frame: a clapperboard icon, the title in
  `label-md` at weight 800, "SineBU" in `badge`. Any card opens the film
  sheet. A `caption` credits TMDB, Wikidata and SineBU.
- Filters: a "Filtre" button beside a meal's heading opens a card of chips
  (Etsiz, 600 kcal altı, allergens). A dish that fails a filter stays in the
  list, dimmed: its icon tile turns `surface-2`, its name `muted`, and the
  reason replaces the kcal line. Dimming never uses opacity, so the reason
  keeps the `muted` contrast.
- Tray bar: a `card` that sticks above the tab bar while its meal is on
  screen: dish count, the kcal of the dishes that state it, how many do not,
  and "Boşalt".
- Notifications: on Daha, under the settings, a `card` row with an
  `icon-tile` (a bell), "Bildirimler" and its state (Kapalı, Açık, blocked
  by the browser), and a pill button: "Aç" on `accent`, "Kapat" on
  `surface-2`. Only on boun.app, where OneSignal loads.
- Campus from location: in the settings card, under the campus chips, a
  switch "Kampüsü konumdan seç" (track `faint`, `accent` when on; thumb
  `surface`) with a caption saying the location stays on the phone. When on,
  one status line follows ("Konuma göre: Kuzey", not on a campus, permission
  off with how to allow it), and a "Şimdi bul" pill on `surface-2` when only
  a tap can ask. Turning it on is the only thing that may make the browser
  ask for location; picking a campus by hand turns it off.
- İETT: on Kampüs under the mekik, a `hint` first saying the times are
  planned and to check İETT for cancellations, then one `card` per line
  (59RK, 59HS): the code, the direction from the student's campus (from
  Sarıtepe on Kilyos) with a swap button after it (a 44px button around a
  30px `surface-2` tile with an `accent` arrow, as a calendar row's "+")
  that shows the other terminal's buses and is remembered per line, a link
  to the line on iett.istanbul, today's İETT
  notices in a `hint`, and the next three times as in the mekik card. A
  marked time shows its letter in `muted` and İETT's own note for it below.
  It stays off Bugün: the mekik shows there only once a student picks a
  route, and İETT has no such choice to earn the room.
- Meal prices: on Kampüs under the cafeteria hours, "Yemek ücretleri". The
  students' `card` holds `surface-2` tiles: Kahvaltı and "Öğle ve akşam"
  while lunch and dinner cost the same, else Kahvaltı, Öğle and Akşam; the
  meal in `caption` `muted`, the price in `stat-sm` ("75 ₺"). Under them a
  `label-sm` `muted` underlined link says since when and opens the
  announcement ("1 Temmuz 2026 itibarıyla · 30 Haziran 2026 tarihli
  duyuru"). Then "Öğrenci yemek ücreti" over time: a `card` with a two-way
  toggle under the title, styled as Menü's view toggle at 32px ("Kahvaltı",
  "Öğle ve akşam", the latter first shown), then one 44px row per change,
  oldest first, each opening its announcement: the month in `label-sm`
  `muted`, a 12px `bar` from a zero and a scale both series share, the price
  at its end in `label-md`. Every price is printed, so nothing hides behind a
  hover. The lunch and dinner line uses lunch's prices; a row where dinner
  differs prints "akşam 80 ₺" after it. Rows from before the oldest
  announcement come from news, a report, a guide or a blog (prices.json
  `earlier`): they open that source and carry its kind after the price in
  `caption` `muted` ("haber", "rapor", "rehber", "blog"), with the campus
  when the price is one campus's ("haber · Kilyos"), and the caption under
  the toggle, one line, says they are approximate and some may be missing
  ("Eylül 2024 öncesi satırlar yaklaşık, eksik olabilir.").
  Staff and guests sit behind a fold, one row per line of the announcement's
  table with its Turkish label as written and the price in tabular figures.
  A number shows only for the announcement the cafeteria last published for
  that audience, and only when the data job read it (`src/lib/prices.ts`);
  otherwise that audience gets the announcement's link in a `Links` card,
  never an older price.
- Ramadan hours: on a day of Ramadan (Diyanet's dates, `src/lib/ramadan.ts`)
  whose hours announcement the data job read, Bugün follows the announced
  windows. The hero adds "Sahur" before dawn, and dinner becomes "İftar ve
  akşam" with the evening window, in the hero and in the meal list. Sahur
  has no menu of its own, so while it is served or next the list opens the
  day's first meal. Under the hero a `card` "Ramazan saatleri" (a moon icon
  in `accent`, headed as the announcement card) lists the windows in
  `body-md` with tabular figures, the campuses when the announcement names
  them, and where sahur can be taken away, in the announcement's terms, in
  `label-sm` `muted`; then the announcement's date as an underlined
  `label-sm` `muted` link, as the prices' source. An announcement the job
  could not read gets the card with a note and its link, and the usual
  hours stay. Kampüs's hours table follows the same windows: a "Sahur" row
  first, dinner's row as "İftar ve akşam", the status line likewise, and
  over the hours page's source a second `caption` link, "Ramazan saatleri:
  17 Şubat 2026 tarihli duyuru". On the evening before the first fast,
  once the day's service is over, the table turns to tomorrow's hours and
  its badge says "Yarın". An unread announcement adds the note and the
  link under the usual table. In a Ramadan the cafeteria has not announced
  hours for, and on the evening before it, the usual hours stand with a
  note: a `hint` under Bugün's hero, a `caption` under Kampüs's table
  ("Ramazan saatleri henüz duyurulmadı; olağan saatler gösteriliyor").
  Outside Ramadan nothing waits for `ramadan.json`.
- Data status: `/status/`, a page of its own opened from the first links on
  Daha, with the SineBU archive's back link and `headline-md` title. The
  answer comes first, in a `card`: a 24px icon in `accent` and one line in
  `title-md` ("Menüler güncel", "Menüler güncel olmayabilir" or "Önümüzdeki
  7 gün için menü yok"), then when the data was last updated and how long
  ago, in `label-md` `muted`. "Kaynaklar" is one `card` with a 54px row per
  source, the menus first and then whatever fails: an 18px icon, the
  source's name in `body-md` and its state in `label-sm` `muted`. The state
  is always words, and each has its own icon: a check in `accent`
  ("Çalışıyor"), a refresh arrow in `muted` for one or two missed runs, which
  are normal ("Son denemede okunamadı · 5 saattir"), and a circled
  exclamation mark in `fg` from the third ("Okunamıyor · 2 gündür, son 4
  denemede"), the limit at which `job/health.py` opens an issue. While
  anything fails a `hint` above the card says the earlier data stays. No
  error text: that is for the run log, linked at the end.
- Next shuttle: a small `card` on Bugün once the student picks a route on
  Kampüs: the next bus in `stat-sm` with how long until it, then the stops
  in `label-sm` `muted`. A ring route has no departure times, so the card
  gives the university's line for it ("08:30 ile 19:00 arası her 5 dakikada
  bir"), with the same repeat icon as on Kampüs.
- Weather: a small `card` on Bugün with an `icon-tile`, the temperature in
  `stat-sm`, and "Hava verisi: Open-Meteo.com", as Open-Meteo's licence
  (CC BY 4.0) asks. Until the answer comes, a `surface-2` box laid out with
  ordinary values holds its place, so the dates below do not move; when no
  answer comes in 5 seconds the box goes and leaves no gap.

## Do's and Don'ts

- Do write the university's label "Vegan" as theirs: the switch's caption
  says so, and the ingredient warning checks the label against their own
  list. An ingredient the table does not know is not flagged.
- Do show allergens as "İçerebilir (listeye göre)", or "(adına göre)" for a
  dish with no list: they come from the words of the ingredient list and
  the name, not from the kitchen. Meat is the same kind
  of hint, from the dish's name and list; a dish with neither is unknown,
  not meatless.
- Don't use colour alone for state: the selected chip also changes weight,
  and the open dot sits next to the word "Şimdi".
- Do label every dish photo as an example: the university publishes no
  photos, so a photo shows the dish in general, never the cafeteria's plate.
  The sheet labels its photo; the photo view labels its tiles once, over
  them.
  An empty slot beats a photo of the wrong dish.
- Don't animate when the phone asks for reduced motion.
- Don't put a hex value in a component: add a token here and in the module.

## Tokens in code

`src/design/tokens.ts` transcribes the front matter, and `panda.config.ts`
builds Panda's semantic tokens from it. `src/design/tokens.test.ts` compares
the two in both directions and checks the contrast of each text pair the
components use.

## Linter

`pnpm run lint:design` runs Google's `design.md` linter (pinned). Accepted
warnings (0.5.0, 2026-12-22): `contrast-ratio` on `chevron` (3.06:1) and
`chevron-dark` (4.21:1). The linter treats every pair as text; the chevron
is an icon, which WCAG asks 3:1 of, and `tokens.test.ts` checks it at that.
