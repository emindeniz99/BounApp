# Dish group audit, 2026-12-09

The owner found "Tavuklu Sebze Sote" and "Sebzeli Tavuk Sote" listed as two
dishes when the cafeteria serves one. That pair was merged on its own branch
(`feat/dish-photos-6`, now in master). This audit checks the rest of `job/dish_groups.json`
both ways: names that are one dish but sit in separate groups, and groups
that join two dishes. Each case is judged by what the dish is: its
ingredient list and kcal, the menu slot it fills, and when it was served.
String similarity only finds the candidates.

The scripts are in `2026-12-09-dish-group-audit/` beside this note.
`decisions.json` holds the sure decisions, and `apply.py` writes them into
the groups file.

## Counts

| | |
|---|---|
| Day files read | 2,583 (2019-01-01 to 2026-12-31, data branch at 8ef0754) |
| Menu names served | 1,323 spellings, 1,276 spelling keys |
| Groups in the file | 1,116 (every served name is listed except Magnolya, which the matcher joins to Magnolia) |
| Candidate pairs across groups | 684 |
| Name pairs inside groups | 182 |
| Sure merges | 60, which fold 71 groups into 60 others |
| Sure splits | 1 (one name moves to another group) |
| Unsure | 19, all kept apart (owner, 2026-12-18) |
| Groups after the decisions | 1,045 |

## Method

`audit.py` reads every day file and builds, per spelling key: servings,
the meal and menu of each (standard, vegetarian, vegan, takeaway), the
category, the ingredient lists and kcal. It pairs groups whose names could
name one dish: the same root words in another order, `-li` against the bare
word ("Mantarlı Tavuk" and "Tavuklu Mantar"), a letter or two apart, a
presentation word more ("Fırın", "Garnitürlü", "Soslu", "Usulü"), or one
word more. For each pair it records whether the two were ever in the same
menu, meal or day, the months they share and how far their ingredient
lists overlap. Inside each group it does the same for every pair of names.
`detail.py` prints one name's every serving with the rest of that menu, for
reading a case by hand. Every merge and split below was read that way.

How the menus counted as evidence:

- The archive's vegetarian menu holds the meatless main. A plain name
  served only there ("Kuru Fasulye", "Mantı") is the meatless dish, and a
  name on the vegetarian menu at the same meal as "Kıymalı X" on the
  standard one is X without mince.
- Two names that take turns in one slot over the years and never appear on
  the same day are one dish when their lists or the dish itself agree. A
  shared month alone proves nothing.
- Two names at both meals of one day count as a hint of two dishes only if
  the dish itself rarely appears at both meals. Soslu Makarna is at lunch
  and dinner of the same day 44 times, so one such day with Domates Soslu
  Makarna does not separate them.
- The takeaway menu runs on its own, so a standard dish beside a takeaway
  dish at the same meal is weak evidence either way.
- A vegan dish and its standard twin stay apart: `app/src/lib/meal.ts`
  compares dish keys to tell a full vegan menu from a substitute.

No web search was needed; the Turkish dish names used here are common ones.

## What a merge does to favourites, photos and history

- Favourites are saved under the menu's spelling (`name_key`), which a
  merge does not change. The app compares `dishKey(saved)` with
  `dishKey(name)` when it draws a menu, so a favourite saved under any
  spelling of a merged group lights up for every spelling of it. No saved
  favourite is lost; a favourite of "Kıymalı Mercimek", for example, now
  also marks "Kıymalı Yeşil Mercimek". The shared vectors in
  `job/tests/fixtures/dish_keys.json` and `favorites.test.ts` check this.
- Photos are keyed by spelling too, and `photoOf` finds a group's photo for
  any spelling. `apply.py` renames each photo to its group's Turkish and
  English name, as `photos.test.ts` requires. Thirteen merges give a dish
  a second photo. Seven of those are the same picture twice; for the other
  six, `decisions.json` keeps the photo that matches the dish's own list.
  `apply.py` removes the 13 extra entries and the 12 files and thumbnails
  no entry uses any more (two entries shared one file). Şehriye Çorbası
  keeps the two photos it had before.
- History joins: `job/dishes.py` gathers every id of a dish key into one
  history, so times served and "last served" cover all the merged names.
  The highlight table (`app/src/lib/fixtures/highlights.txt`) shows it,
  for example Mısırlı Yeşil Salata from 2% to 4% of meals.
- Each merge keeps the first name of the kept group first, so that group's
  key does not move. The joined groups' keys go; `dishes.json` "keys"
  publishes the new ones on the next job run.

## Sure merges

"Same day" is the most days any two of the joined groups shared. Servings
count meals; "std" is the standard menu, "veg" the vegetarian one.

| keep | joins | same day | why |
|---|---|---|---|
| Etsiz Kuru Fasulye (196, 2019-2026, 267 kcal; veg 189, vegan 7) | Kuru Fasulye (13, 2023-2026; veg 13); Kıymasız Kuru Fasulye (2, 2022; veg 2) | 0 | Kuru Fasulye (13 times, 2023-2026) and Kıymasız Kuru Fasulye (twice in 2022) were only ever the vegetarian menu's main, this meatless dish's place. |
| Etsiz Taze Fasulye (161, 2019-2026, 132 kcal; veg 157, vegan 4) | Kıymasız Taze Fasulye (3, 2022-2023; veg 3) | 0 | Kıymasız Taze Fasulye was the vegetarian menu's main all three times, beside Kıymalı Taze Fasulye on the standard menu. |
| Patlıcan Musakkası (35, 2019-2025, 475 kcal; std 34, veg 1) | Etli Patlıcan Musakkası (1, 2026; std 1); Kıymalı Patlıcan Musakkası (1, 2023; std 1) | 0 | Patlıcan Musakkası's list has beef (dana eti 90 gr, 475 kcal); Etli and Kıymalı Patlıcan Musakkası were the standard menu's main once each. |
| Karışık Musakka (15, 2019-2025, 475 kcal; std 15) | Etli Karışık Musakka (3, 2022; std 3); Kıymalı Karışık Musakka (3, 2022-2025; std 3) | 0 | Karışık Musakka's list has beef (475 kcal); Etli and Kıymalı Karışık Musakka are the same standard-menu main, three times each in 2022-2025, never on the same day. |
| Etsiz Karışık Musakka (4, 2022-2023; veg 4) | Kıymasız Karışık Musakka (1, 2022; veg 1) | 0 | Kıymasız Karışık Musakka was the vegetarian menu's main on 2022-06-23, beside Kıymalı Karışık Musakka on the standard menu. |
| Etsiz Kabak Musakkası (1, 2022; veg 1) | Kabak Musakkası (1, 2019; veg 1) | 0 | Kabak Musakkası was the vegetarian menu's main in 2019, beside Etli Kabak Musakkası on the standard menu. |
| Etli Patates Musakkası (3, 2021-2025; std 3) | Fırın Patates Musakkası (3, 2019-2023, 428 kcal; std 3) | 0 | Fırın Patates Musakkası's list has beef (428 kcal) and it is the standard menu's main; a musakka is baked, so 'fırın' adds nothing. |
| Etli Patlıcan Dolması (8, 2022-2024, 389 kcal; std 8) | Kıymalı Kuru Patlıcan Dolması (7, 2019-2023, 389 kcal; std 7); Etli Kuru Patlıcan Dolması (2, 2019-2024; std 2) | 0 | One recipe at 389 kcal: dried aubergines (kuru patlıcan 30 gr) stuffed with beef. Etli Patlıcan Dolması's list names kuru patlıcan; Kıymalı Kuru Patlıcan Dolması's is the same list with dana kıyma. Standard-menu mains, never on the same day. |
| Etli Dolma (21, 2019-2026, 189 kcal; std 16, takeaway 5) | Etli Biber Dolması (16, 2019-2024, 230 kcal; std 16) | 0 | Etli Dolma's list is peppers stuffed with beef (dolmalık biber 100 gr, dana eti); both standard-menu mains, never on the same day. |
| Etsiz Dolma (13, 2020-2025; veg 13) | Etsiz Biber Dolması (5, 2021-2022; veg 5) | 0 | Etsiz Dolma is the vegetarian menu's twin of Etli Dolma, which is stuffed peppers; Etsiz Biber Dolması is the same vegetarian-menu main, 2021-2022. |
| Etli Karışık Dolma (61, 2019-2026, 390 kcal; std 60, takeaway 1) | Kıymalı Karışık Dolma (3, 2022-2024; std 3) | 0 | Kıymalı Karışık Dolma is the standard menu's main with mince, three times in 2022-2024, never on a day with Etli Karışık Dolma. |
| Etsiz Kabak Dolması (2, 2021-2022; veg 2) | Kabak Dolması (2, 2019-2020, 155 kcal; veg 2) | 0 | Kabak Dolması was the vegetarian menu's main both times (2019, 2020), as Etsiz Kabak Dolması was (2021, 2022). |
| Arpa Şehriye Çorbası (43, 2019-2024, 95 kcal; std 43) | Arpa Şehriyeli Çorba (6, 2024-2026, 95 kcal; std 6) | 0 | The same soup at 95 kcal under a new name: Arpa Şehriye Çorbası until 2024-03, Arpa Şehriyeli Çorba from 2024-08. |
| Şehriye Çorbası (210, 2019-2026, 95 kcal; std 210, vegan 2) | Maydanozlu Şehriye Çorbası (18, 2019-2025, 95 kcal; std 18) | 0 | Maydanozlu Şehriye Çorbası's list is Tel Şehriye Çorbası's at 95 kcal; the parsley is a garnish. Never on the same day. |
| Mantar Çorbası (176, 2019-2026, 107 kcal; std 176) | Kremalı Mantar Çorbası (13, 2019-2026, 107 kcal; std 13) | 0 | Mantar Çorbası's list has cream already (krema 5 gr); Kremalı Mantar Çorbası's is the same, 107 kcal both. |
| Buğday Çorbası (31, 2019-2025, 250 kcal; std 31) | Salçalı Buğday Çorbası (19, 2025-2026, 187 kcal; std 19, vegan 4) | 0 | The same ingredients under a new name: Buğday Çorbası until 2025-03, Salçalı Buğday Çorbası from 2025-04. Domatesli Buğday Çorbası is another soup. |
| Tavuk Suyu Çorbası (79, 2019-2026, 132 kcal; std 79) | Şehriyeli Tavuk Suyu Çorbası (1, 2026; std 1) | 0 | Most Tavuk Suyu Çorbası lists have tel şehriye; Şehriyeli says so, once in 2026. |
| Yayla Çorbası (196, 2019-2026, 140 kcal; std 196) | Kekikli Yayla Çorbası (1, 2024, 140 kcal; std 1) | 0 | Kekikli Yayla Çorbası is Yayla Çorbası's list and 140 kcal with thyme for mint, once in 2024. |
| Ayran Aşı Çorbası (40, 2019-2026, 371 kcal; std 40) | Soğuk Ayran Aşı Çorbası (8, 2019-2026, 371 kcal; std 8) | 0 | Ayran aşı is the cold summer soup: 34 of Ayran Aşı Çorbası's 40 servings were in June to September, and both lists are the same at 371 kcal, so 'soğuk' adds nothing. |
| Soslu Makarna (772, 2019-2026, 165 kcal; std 765, takeaway 9, vegan 3) | Domates Soslu Makarna (37, 2022-2026, 165 kcal; std 36, takeaway 4, vegan 3); Domatesli Makarna (3, 2019-2023, 178 kcal; std 3) | 2 | Domates Soslu Makarna has Soslu Makarna's list and 165 kcal: the sauce is tomato. Domatesli Makarna is the same. Soslu Makarna is at both meals of a day 44 times, so the one day with Soslu Makarna at lunch and Domates Soslu Makarna at dinner (2022-02-10) is no sign of two dishes. |
| Kekik Soslu Makarna (30, 2022-2026, 184 kcal; std 29, takeaway 1) | Kekikli Makarna (6, 2025-2026; std 6) | 0 | Kekikli Makarna (6 times, 2025-2026) is the thyme pasta under a shorter name, never on a day with Kekik Soslu Makarna. |
| Mantar Soslu Makarna (24, 2019-2026, 145 kcal; std 24) | Mantarlı Makarna (3, 2022; std 3) | 0 | Mantarlı Makarna (3 times in 2022) is the mushroom pasta under a shorter name. |
| Köri Soslu Makarna (34, 2022-2026, 344 kcal; std 34) | Körili Makarna (1, 2026; std 1) | 0 | Körili Makarna (once, 2026) is the curry pasta under a shorter name. |
| Mantarlı Tavuk Sote (15, 2019-2025, 300 kcal; std 15) | Tavuklu Mantar Sote (14, 2021-2026, 169 kcal; std 13, takeaway 1); Mantar Soslu Tavuk Sote (7, 2021-2024, 169 kcal; std 7) | 0 | Chicken and mushroom sauté in three word orders: the same ingredients (tavuk, mantar, patates, salça), standard-menu mains, never on the same day. |
| Mantar Soslu Tavuk Şinitzel (7, 2022-2024; std 7) | Mantarlı Tavuk Şinitzel (1, 2021; std 1) | 0 | Mantarlı Tavuk Şinitzel (once, 2021) is the schnitzel with mushroom sauce under a shorter name. |
| Kremalı Mantar Soslu Tavuk (3, 2023; std 3) | Kremalı Mantarlı Tavuk (3, 2025-2026; std 3) | 0 | Kremalı Mantar Soslu Tavuk in 2023 and Kremalı Mantarlı Tavuk in 2025-2026: the same lunch main under a shorter name. |
| Vişneli Muhallebi (5, 2021-2023; std 5) | Vişne Soslu Muhallebi (3, 2023-2024; std 3) | 0 | Vişneli Muhallebi in 2021-2023 and Vişne Soslu Muhallebi in 2023-2024: milk pudding with sour cherry sauce. |
| Sebzeli Mantar Sote (5, 2023-2025; veg 5) | Mantarlı Sebze Sote (1, 2025; veg 1) | 0 | Mushroom and vegetable sauté in the other word order, the vegetarian menu's main. |
| Sebzeli Patates Yemeği (15, 2023-2026; veg 13, vegan 2) | Patatesli Sebze Yemeği (1, 2026; veg 1); Fırında Sebzeli Patates Yemeği (1, 2022; veg 1) | 0 | The vegetarian menu's potato and vegetable main in the other word order, and once with 'fırında'. |
| Mantarlı Et Sote (35, 2019-2026, 375 kcal; std 35) | Etli Mantar Sote (21, 2022-2026, 340 kcal; std 21) | 0 | Beef and mushroom sauté in the other word order: the lists mostly agree, and the two names, both in use from 2022 to 2026, never shared a month. |
| Tavuk Baget (26, 2019-2026, 410 kcal; std 26) | Fırın Tavuk Baget (25, 2019-2025, 410 kcal; std 25); Garnitürlü Fırın Baget (2, 2019-2020; std 2) | 0 | Tavuk Baget's list is Fırın Baget's (tavuk but 280 gr, 410 kcal): the drumsticks are baked. Garnitürlü names the garnish. Tavuk Baget Haşlama, boiled, is another dish. |
| Tavuk Sarması (10, 2019-2022, 333 kcal; std 10) | Garnitürlü Tavuk Sarması (3, 2024-2026, 333 kcal; std 3) | 0 | Garnitürlü Tavuk Sarması has the same list and 333 kcal. |
| Tavuk Sote (32, 2019-2025, 300 kcal; std 32) | Garnitürlü Tavuk Sote (2, 2026; std 2) | 0 | Garnitürlü names the garnish: twice in 2026, the standard menu's main. |
| Hasanpaşa Köfte (29, 2019-2026, 430 kcal; std 29) | Garnitürlü Hasanpaşa Köfte (17, 2020-2026, 510 kcal; std 17); Püreli Hasanpaşa Köfte (12, 2021-2023, 228 kcal; std 12) | 0 | Hasanpaşa köfte is köfte under mashed potato, so 'püreli' adds nothing, and 'garnitürlü' names the garnish. The three names took turns on the standard menu from 2019 to 2026 and shared a month once. |
| Mücver (212, 2019-2026, 230 kcal; veg 201, std 6, vegan 5) | Fırın Mücver (3, 2022; veg 3) | 0 | Fırın Mücver was the vegetarian menu's main three times in 2022, Mücver's place. |
| Sebze Graten (47, 2019-2026, 244 kcal; veg 45, std 2) | Fırın Sebze Graten (2, 2025; veg 2) | 0 | A gratin is baked; 'fırın' adds nothing. |
| Sebze Türlüsü (186, 2019-2026, 108 kcal; veg 185, std 1, vegan 1) | Fırında Sebze Türlüsü (1, 2022; veg 1) | 0 | Fırında Sebze Türlüsü was the vegetarian menu's main once, in 2022, Sebze Türlüsü's place. |
| Soslu Hindi Sote (6, 2026; takeaway 5, std 1) | Hindi Sote (2, 2026; takeaway 2) | 0 | Both on the takeaway menu from 2026-10 to 2026-12, never on the same day. |
| Etsiz Mantı (44, 2023-2026, 258 kcal; veg 39, vegan 5) | Mantı (8, 2025; veg 8) | 0 | Mantı was the vegetarian menu's main all eight times (2025), Etsiz Mantı's place. Vegan Mantı is another dish. |
| Patates Yemeği (51, 2019-2026, 386 kcal; veg 51) | Etsiz Patates Yemeği (3, 2024-2026; veg 2, vegan 1) | 0 | Patates Yemeği is a vegetarian-menu main; Etsiz says so. |
| Karnabahar Yemeği (101, 2019-2026, 88 kcal; veg 98, std 2, vegan 1) | Kıymasız Karnabahar (6, 2019-2021, 88 kcal; veg 6) | 0 | Kıymasız Karnabahar has Karnabahar Yemeği's 88 kcal and its place, the vegetarian menu's main. |
| Turşu (327, 2019-2026, 55 kcal; std 327, vegan 6) | Karışık Turşu (11, 2021-2025; std 11) | 0 | The pickles side is mixed pickles; Karışık says so. |
| Soda (857, 2019-2026; std 857, vegan 14) | Sade Soda (23, 2022-2026; std 23) | 1 | Sade means plain: mineral water without a flavour. |
| Çıtır Tavuk (30, 2020-2026, 611 kcal; std 29, takeaway 1) | Paneli Çıtır Tavuk (1, 2024; std 1) | 0 | Çıtır tavuk is breaded; 'paneli' says so. |
| Çoban Kavurma (21, 2019-2026, 332 kcal; std 20, takeaway 1) | Sebzeli Çoban Kavurma (1, 2023; std 1) | 0 | Çoban Kavurma's list has peppers and tomato already. |
| Yeşil Mercimekli Kuskus Salatası (6, 2026; std 6) | Yeşil Mercimekli Kuskus (3, 2025-2026; std 3); Mercimekli Kuskus Salatası (4, 2025-2026; std 4, vegan 1) | 0 | One cold side in three spellings, 2025-2026, never on the same day. |
| Sebze Sote (129, 2019-2026, 110 kcal; veg 127, vegan 2) | Karışık Sebze Sote (1, 2023; veg 1) | 0 | Sebze sote is mixed vegetables; Karışık Sebze Sote was the vegetarian menu's main once, Sebze Sote's place. |
| Bahar Pilavı (1, 2025; std 1) | Sebzeli Bahar Pilavı (1, 2026; std 1) | 0 | Bahar pilavı is rice with spring vegetables; 'sebzeli' says so. |
| Fırın Patates (3, 2024-2025; std 3) | Baharatlı Fırın Patates (2, 2025; std 2) | 0 | The lunch side of roast potatoes, 2024-2025; the spices are named twice in 2025. |
| Jülyen Kebap (9, 2019-2026, 545 kcal; std 9) | Patatesli Jülyen Kebap (1, 2020; std 1) | 0 | Jülyen Kebap's list has potato (patates 100 gr). |
| Kabak Beğendili Kebap (49, 2019-2026, 400 kcal; std 49) | Kabak Beğendili Tas Kebabı (2, 2026; std 2) | 0 | Kabak Beğendili Kebap's list is a tas kebabı, diced beef in tomato, on courgette beğendi. |
| Etli Sinop Mantı (5, 2026; std 5) | Soslu Etli Sinop Mantı (2, 2026; std 2); Soslu Sinop Mantı (3, 2026; std 3) | 0 | Sinop mantı is filled with meat and served with a sauce; the three names are one standard-menu main in 2026, never on the same day. |
| Mısırlı Salata (44, 2019-2026, 94 kcal; std 44, vegan 3) | Mısırlı Yeşil Salata (19, 2025-2026; std 19, vegan 2) | 0 | Mısırlı Salata's list is lettuce with corn (göbek 140 gr, mısır 10 gr): the green salad. Never on the same day. |
| Tavuk Şiş (10, 2024-2026, 329 kcal; std 10) | Fırın Tavuk Şiş (3, 2019-2024, 260 kcal; std 3) | 0 | Fırın Tavuk Şiş until 2024-01 and Tavuk Şiş from 2024-08 list the same: chicken with potato, yogurt and tomato paste. |
| Patlıcan Oturtma (22, 2021-2026, 201 kcal; std 22) | Kıymalı Patlıcan Oturtma (11, 2019-2023, 475 kcal; std 11) | 0 | Patlıcan Oturtma's list has beef too (dana eti 60 gr): oturtma is aubergine under mince. Both standard-menu mains, never on the same day. |
| Kıymalı Yeşil Mercimek (53, 2022-2026, 284 kcal; std 53) | Kıymalı Mercimek (46, 2019-2023, 390 kcal; std 46) | 0 | Kıymalı Mercimek's list is green lentils (yeşil mercimek 50 gr) with 80 gr of beef, the recipe Kıymalı Yeşil Mercimek took over in 2022. Never on the same day. |
| Yeşil Mercimek Salatası (28, 2024-2026; std 28, vegan 2) | Mercimek Salatası (9, 2019-2022; std 9) | 0 | A lentil salad is made with green lentils, and the menu leaves 'yeşil' out elsewhere too (Kıymalı Mercimek is yeşil mercimek by its list). Mercimek Salatası until 2022, Yeşil Mercimek Salatası from 2024. |
| Mercimekli Bulgur Pilavı (70, 2019-2026, 264 kcal; std 70, vegan 1) | Yeşil Mercimekli Bulgur Pilavı (12, 2022-2026; std 12) | 0 | Mercimekli Bulgur Pilavı's list names yeşil mercimek. Never on the same day. |
| Etsiz Barbunya (29, 2019-2025, 255 kcal; veg 29) | Sıcak Barbunya (42, 2019-2024, 255 kcal; veg 42) | 0 | The same list and 255 kcal, and both only ever the vegetarian menu's main. Never on the same day. |
| Sebzeli Pirinç Pilavı (68, 2019-2026, 310 kcal; std 68) | Garnitürlü Pirinç Pilavı (50, 2022-2026; std 50) | 0 | The same list: rice with peas and carrots. Both standard-menu sides, never on the same day. |

## Sure split

**Köri Soslu Piliç** moves from Köri Soslu Tavuk to **Köri Soslu Tavuk
Sote**. The group joined it to Köri Soslu Tavuk because piliç and tavuk
both mean chicken. Its own list says otherwise: chicken 150 gr, potato
110 gr and curry at 300 kcal, the sauté's card (chicken 150 gr, potato
60 gr, curry 1 gr, 300 kcal). Köri Soslu Tavuk is chicken breast in cream
at 210 kcal. A new `apart` entry keeps the two from joining again. Six
servings (2019-2020 and 2024) move from one history to the other; a
favourite saved under "Köri Soslu Piliç" now marks the sauté.

No other group joins two dishes. Of the 182 name pairs inside groups, 25
have lists or kcal that differ, or met on one day. Köri Soslu Piliç is the
split. The rest are one dish written up on another card or portion
(Kıymalı Ispanak at 240 and 146 kcal, Gendime and Kendime Çorbası), two
meals or two menus of one day (Pirinç Pilavı and Sade Pirinç Pilavı at
lunch and dinner; Cheesecake, Magnolia and Ice Tea on the standard and
takeaway menus), or a
pair whose "why" already covers it. Çin Usulü Piliç Kavurma (one serving,
with mushroom and currants) belongs to question 11.

## Two earlier judgments this audit overrules

The file kept two pairs apart because the plain name had no ingredient
list:

- "Kuru Fasulye / Kuru Fasülye Yemeği": "it may be with meat". All 13 of
  Kuru Fasulye's servings were the vegetarian menu's main.
- "Kıymasız Taze Fasulye / Etsiz Taze Fasulye": "no ingredient list to
  prove it". Kıymasız Taze Fasulye was the vegetarian main all three times,
  each at the same meal as Kıymalı Taze Fasulye on the standard menu
  (2022-01-30, 2022-03-09, 2023-06-30).

The menu slot answers what the missing list could not, so both `apart`
entries go and the names join the meatless groups.

## Checked and kept apart

These pairs came up as candidates and are different dishes; the file
already keeps them apart, and nothing changes:

- Different main ingredient or filling: Tepsi Böreği (spinach) and
  Patatesli Tepsi Böreği (potato), at the same 337 kcal; Şehzade Kebabı
  (beef and aubergine) and Tavuklu Şehzade Kebabı; Tavuk Sarması,
  Ispanaklı Tavuk Sarması and Sebzeli Tavuk Sarması (bonfile, 435 kcal);
  Hasanpaşa Köfte and its Sebzeli and Ispanaklı versions; Arpa Şehriye
  Çorbası (orzo) and Şehriye Çorbası (tel şehriye); Arpa Şehriye Pilavı and
  Arpa Şehriyeli Pirinç Pilavı (405 against 291 kcal); Domatesli Buğday
  Çorbası and Buğday Çorbası.
- Different cooking or recipe: Fırın Sütlaç and Sütlaç; Tavuk Baget and
  Tavuk Baget Haşlama; Meksika Soslu Tavuk (bonfile in cream, 465 kcal)
  and Meksika Usulü Tavuk (leg with mashed potato); Köri Soslu Tavuk
  (cream, 210 kcal) and Köri Soslu Tavuk Sote (potato, 300 kcal), served
  side by side for seven years; Makarna and Soslu Makarna; Spagetti and
  Soslu Spagetti; Fırın Hindi and Soslu Hindi; Garnitürlü Salata (365 kcal)
  and Salata.
- With and without meat, or mince against cubes: Etli and Kıymalı
  Bezelye, Kuru Fasulye and Taze Fasulye; Kıymalı Yeşil Mercimek and Yeşil
  Mercimek Yemeği (48 meals together); Sebze Köfte (vegetarian) and
  Sebzeli Köfte (standard).
- Vegan and standard twins: Harput Köfte, Hamburger, Mantı, Sebze Çorbası.
- A named dish against a generic one: Alaca Çorbası has Buğday Çorbası's
  list but is a regional soup of its own; Dövmeli Alaca; Cacık and Kuru
  Cacık.

## Unsure: kept apart

Settled by the owner on 2026-12-18: none of these is merged. The owner
read the pairs as different dishes, and set the rule for any later
audit: a merge needs evidence that the dish is the same (the menus, the
ingredient lists, what the dish is); a pair the evidence leaves unsure
stays apart. The questions below are kept as the record of what was
asked. A is the audit's lean unless it says otherwise.

1. **Krutonlu soups.** Krutonlu Mercimek Çorbası (21, 2024-2026) and
   Mercimek Çorbası (303), both 155 kcal; Krutonlu Süzme Mercimek Çorbası
   (21) and Süzme Mercimek Çorbası (134), both 155 kcal; Krutonlu Ezogelin
   Çorbası (13, 2025-2026) and Ezogelin Çorbası (370), both 186 kcal;
   Krutonlu Domates Çorbası (87, 172 kcal) and Domates Çorbası (302,
   110 kcal). Never on the same day, but both names run in the same years.
   A: keep apart, the croutons are part of what you get. B: merge each pair,
   croutons are a garnish.
2. **Hot dish against the olive-oil dish with the same list.** Pırasa
   Yemeği (71) and Zeytinyağlı Pırasa (45), 226 kcal; Enginar Yemeği (16)
   and Zeytinyağlı Enginar (113), 147 kcal; Kereviz Yemeği (46) and
   Zeytinyağlı Kereviz (58), 150 kcal; Orbit Fasulye (52) and Zeytinyağlı
   Orbit Fasulye (168), 305 kcal, 18 shared months. The file already keeps
   Brüksel Lahanası and Mantar Yemeği apart from their olive-oil dishes for
   this reason. A: keep apart (served hot against cold). B: merge.
3. **Mitite Köfte (13, 2023-2026) and Soslu Mitite Köfte (27, 420 kcal).**
   Both lists have tomato paste and tomato, and the two never shared a
   month. Misket Köfte (14, 530 kcal) and Soslu Misket Köfte (4, no list)
   ask the same. A: merge each pair. B: keep apart.
4. **İrmik Tatlısı (13, 2019-2022, 262 kcal, no list) and Sütlü İrmik
   Tatlısı (33, 2019-2024, 260 kcal, milk, semolina and cocoa).** Never on
   the same day, but both names ran in the same years, and irmik tatlısı can
   also mean the syrup-soaked semolina cake. Soslu İrmik Tatlısı (5, no
   list) is the same question. A: keep apart. B: merge.
5. **Meksika Köfte (10, 336 kcal: beef, potato, bread) and Meksika Soslu
   Köfte (12, 452 kcal: breadcrumbs, tomato, milk, peppers, chilli).** The
   lists differ. A: keep apart. B: merge.
6. **Patatesli Tas Kebabı (5, 2021-2022, no list) and Tas Kebabı (87).**
   Tas Kebabı's list has no potato. A: keep apart. B: merge.
7. **Pideli Köfte (14, from 2024) and Pideli Parmak Köfte (7, 570 kcal,
   from 2025).** Never in the same month; the lists share 0.4 of their
   ingredients. A: keep apart
   (finger köfte is its own shape). B: merge.
8. **Tavuk Kanat (17, 2019-2023, 287 kcal) and Tavuk Kök Kanat (22,
   2022-2026).** A whole wing against the drumette. A: keep apart. B: merge.
9. **Sebzeli Patates Köfte (7, 2025) and Patates Köfte (16, 2026, 190
   kcal).** Both the vegetarian main, one after the other. A: merge. B:
   keep apart.
10. **Fırın Tavuk But (15, 2023-2026) and Piliç Special But (4,
    2024-2025).** No lists. A: keep apart. B: merge.
11. **Soy sauce and "Chinese" chicken.** Soya Soslu Tavuk (6), Soya Soslu
    Tavuk Sote (3), Soya Soslu Tavuk Kavurma (4, 420 kcal); Çin Usulü Tavuk
    (6), Çin Usulü Tavuk Sote (10), Çin Usulü Tavuk Kavurma (8, 224 kcal).
    The lists overlap (chicken, soy sauce, peppers) but differ in potato
    and vegetables. A: keep the six apart. B: one dish per family.
12. **Sultan Mahmut Çorbası (4, 2020-2022) and Sultan Çorbası (2,
    2023-2024).** No lists. A: keep apart. B: merge.
13. **Takeaway combos with a named side.** The file keeps each side as its
    own dish ("Et Döner ve Fırın Patates", "Et Döner ve Patates", "Et Döner
    ve Patates Kızartması"). Should "Fırın Patates" and "Patates" count as
    one side for Et Döner, Kök Kanat and Çıtır Tavuk, and should İçli Köfte
    ve Garnitür (1) and İçli Köfte ve Sebze Garnitürü (1) join İçli Köfte
    (27)? Izgara Köfte ve Biber (2) and Izgara Köfte, Biber ve Domates (2)
    against Izgara Köfte (15), and Tavuk Tantuni ve Lavaş (7) and Tavuk
    Tantuni Dürüm (1) against Tavuk Tantuni (4), ask the same. A: keep the
    file's rule, a named side is its own dish. B: fold the garnish combos
    into the main dish.
14. **Karışık Dolma (13) into Etli Karışık Dolma (61)?** Eleven servings
    are the standard main with a beef list; two were the vegetarian main,
    one of them on 2023-06-04 beside Etli Karışık Dolma. A merge would show
    "Etli Karışık Dolma" on those vegetarian menus. A: merge. B: leave it.
15. **Zeytinyağlı Kabak Dolması (1, 2024) and Etsiz Kabak Dolması (4 with
    Kabak Dolması).** Its list (rice, mint, yogurt) is the hot meatless
    dolma, but the name says olive oil. A: merge. B: keep apart.
16. **Mantar Soslu Tavuk (8, no list)** against Mantarlı Tavuk Sote (the
    merged group, 36) or Kremalı Mantar Soslu Tavuk (6). A: keep apart. B:
    join Mantarlı Tavuk Sote.
17. **Fırın Köfte (50, 596 kcal) against Soslu Fırın Köfte (1) and Salçalı
    Fırın Köfte (1).** Fırın Köfte's list has no tomato. A: keep apart. B:
    merge.
18. **Körili Tavuk (1, 2026, no list)**: Köri Soslu Tavuk (cream) or Köri
    Soslu Tavuk Sote (potato)? A: leave it alone. B or C: name the one.
19. **Biber Dolması (1, vegetarian menu, 2020)** into Etsiz Dolma? A:
    merge. B: leave it.

## Limits

- The task pointed to `docs/research/2026-12-07-dish-identity-and-groups.md`.
  No branch of the repository has that file; this audit worked from the
  groups file's own "about", "style" and "why" texts instead.
- Candidates come from the names. Two names for one dish with no root word
  in common show up only if someone reads their lists side by side.
  Garnitürlü Pirinç Pilavı and Sebzeli Pirinç Pilavı (the same list, rice
  with peas and carrots) turned up that way; others may remain.
- One menu spelling can name two dishes, and the groups file cannot split a
  spelling. Patates Oturtma is the vegetarian main on some days and the
  standard one on others (its group's "why" says so); Karışık Dolma
  (question 14) and Patlıcan Musakkası (one vegetarian serving out of 35)
  are the same kind.
- The earlier pass kept Melek Pilavı and Şehriyeli Pirinç Pilavı apart
  ("kept apart until it shows they are one"). This audit did not reopen it.

## Reproduce

From the repository root, with a checkout of the data branch at `<data>`:

```sh
PYTHONPATH=. python docs/research/2026-12-09-dish-group-audit/audit.py --data <data> --out <dir>
PYTHONPATH=. python docs/research/2026-12-09-dish-group-audit/detail.py --data <data> "Kuru Fasulye" "Etsiz Kuru Fasulye"
PYTHONPATH=. python docs/research/2026-12-09-dish-group-audit/table.py --data <data>
PYTHONPATH=. python docs/research/2026-12-09-dish-group-audit/apply.py --check
```

`audit.py` printed: names served 1323, spelling keys 1276, groups served
1116, groups in file 1116, unlisted 1, cross candidates 684, within pairs
182. The first run, on 2026-12-09 before the Tavuklu Sebze Sote merge,
found 688 and 180. The data branch has since revised six December days;
that changed some serving counts by one and no decision. `table.py` must run before `apply.py`, since it reads the groups as
they were.
