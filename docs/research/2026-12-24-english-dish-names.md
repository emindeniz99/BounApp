# English dish names, 2026-12-24

"Kuzu Kulağı" was shown as "Lamb's Lettuce" until someone noticed that it is
sorrel. This audit read the other names in `job/dish_groups.json` for the
same kind of mistake. All 1,047 groups were read and 68 English names changed.
No Turkish name, spelling or group changed.

## Method

A table listed every group with its Turkish name, English name, category,
times served and ingredient list, most served first. The data came from
`dishes.json` on the data branch as of 2026-12-23. The whole table was read
line by line.

Two lists from the day files then checked the reading. One showed dishes
whose ingredients have meat, nuts or cheese that the English name does not
mention. The other showed names that sound like meat but were served on the
vegetarian or vegan menu, or have a list without meat. The day files also
supplied lists for 14 dishes that have none in `dishes.json`, and one of
those was Dövmeç. Each case was decided by hand.

Some dishes have no ingredient list. A web search of Turkish recipes settled
Fasulye Diblesi, Belen Tava, Padişah Lokumu, Vişneli Tayfir, Aside Tatlısı,
Mütebbel and Rosto Köfte. Their new names describe the usual recipe, which
the cafeteria may vary.

A name that was correct stayed, even where another word would also do. New
names have at most 43 characters.

## Glossary

| Turkish | English |
|---|---|
| sote | Sauté |
| kavurma | Pan-Fried (Kavurma stays where it is the dish's own name) |
| tava | Pan-Fried or Fried; Tava stays in regional names (Ankara, Elbasan, Belen) |
| haşlama | Boiled |
| güveç | Casserole |
| graten | Gratin |
| oturtma | Bake |
| musakka | Moussaka, "with Meat" or "Meatless" (sebze musakkası is Vegetable Moussaka) |
| türlü, a hot vegetable dish | Vegetable Stew, or Stew |
| zeytinyağlı | in Olive Oil |
| etli, kıymalı, etsiz | with Meat, with Mince, Meatless |
| dolma, yaprak sarma | Stuffed (vegetable), Stuffed Vine Leaves; Dolma for the mixed ones |
| börek | Börek with its Turkish kind (Su, Gül, Kol); tepsi böreği is Tray Börek |
| pilav, bulgur pilavı | Rice Pilaf, Bulgur Pilaf |
| tel şehriye, arpa şehriye | Vermicelli, Orzo |
| erişte | Noodles |
| lor | Curd Cheese |
| muhallebi | Milk Pudding |
| köfte | Köfte with the place or name kept; meatless ones made of potato, lentil or vegetables are Patties |
| misket köfte | Mini Köfte |
| beğendi | Purée, after its vegetable |
| püreli | with Mashed Potatoes |
| tarator over a vegetable | with Garlic Yogurt |
| borani | Borani (with yogurt) |
| garnitür beside a main | with Sides; sebze garnitürü is "with a Side of Vegetables" |
| garnitürlü rice, pasta or salad | with Mixed Vegetables |
| salçalı, as a sauce | in Tomato Sauce |
| terbiyeli | with Egg and Lemon |
| kabak | Courgette, or Pumpkin when the list has bal kabağı |
| kuzu kulağı, semizotu, pazı | Sorrel, Purslane, Chard |

## Changes

### Wrong or misleading (40)

| Turkish | Old | New | Why |
|---|---|---|---|
| Dövmeç | Dövmeç (wheat stew with meat) | Dövmeç (chopped aubergine, tomato, pepper) | meatless: the list is aubergine, tomato, pepper and garlic, with no wheat or meat |
| Kabak Beğendi | Courgette Purée | Beef on Courgette Purée | the list has beef, and it is the standard main |
| Sandal Sefası | Sandal Sefası (courgette boats) | Sandal Sefası (courgette boats with beef) | the list has beef |
| Bamya Çorbası | Okra Soup | Okra Soup with Meat | the list has beef |
| Pizza | Pizza | Salami Pizza | every list has salami |
| Pizza ve Patates | Pizza with Potatoes | Salami Pizza with Potatoes | every list has salami |
| Patlıcan Oturtma | Aubergine Bake | Aubergine Bake with Mince | the list has beef; it read as meatless |
| Karışık Oturtma | Mixed Vegetable Bake | Mixed Vegetable Bake with Mince | the list has beef; it read as meatless |
| Patlıcan Musakkası | Aubergine Moussaka | Aubergine Moussaka with Meat | the list has beef; the potato and courgette moussakas say so |
| Karışık Musakka | Mixed Moussaka | Mixed Moussaka with Meat | the list has beef; the other moussakas say so |
| Karışık Antep Dolması | Mixed Antep Dolma | Mixed Antep Dolma with Meat | the list has beef |
| Karnıyarık | Karnıyarık (stuffed aubergine) | Karnıyarık (aubergine stuffed with mince) | the gloss read as meatless, like İmam Bayıldı |
| İçli Köfte | İçli Köfte (stuffed bulgur balls) | İçli Köfte (mince and walnuts in bulgur) | the gloss left out the meat and the walnuts |
| Yaz Türlüsü | Summer Vegetable Stew | Summer Vegetable Stew with Meat | always the standard main beside a separate vegetarian one; Kış Türlüsü's list has beef |
| Belen Tava | Belen Tava | Belen Tava (baked meat with vegetables) | no gloss; a meat dish from Belen, Hatay |
| Sebzeli Kağıt Kebabı | Kağıt Kebab with Vegetables | Vegetable Kağıt Kebab (baked in paper) | the vegetarian main beside Kağıt Kebabı; it read as meat with vegetables |
| Keşkül | Keşkül (almond pudding) | Keşkül (milk pudding with hazelnuts) | the list has hazelnuts, not almonds |
| Hayrabolu Tatlısı | Hayrabolu (cheese dessert in syrup) | Hayrabolu (cheese dessert with walnuts) | the list has walnuts |
| Kabak Tatlısı | Pumpkin Dessert | Pumpkin Dessert with Walnuts | the list has walnuts |
| Kıbrıs Tatlısı | Cyprus Dessert (coconut cake) | Cyprus Dessert (coconut and walnut cake) | the list has walnuts |
| Buhara Pilavı | Bukhara Pilaf (rice with lamb) | Bukhara Pilaf (rice with lamb and nuts) | the list has almonds and pine nuts |
| Su Böreği | Su Börek (layered pastry) | Su Börek (layered cheese pastry) | the filling is white cheese |
| Elbasan Tava | Elbasan Tava (baked beef and yogurt) | Elbasan Tava (beef baked in white sauce) | no list has yogurt; it is milk, flour and cheese |
| Rosto Köfte | Roast Köfte | Rosto Köfte (meatloaf) | "roast" was a false friend: it is a sliced meatloaf |
| Püreli Rosto Köfte | Roast Köfte with Mashed Potatoes | Rosto Köfte with Mashed Potatoes | follows Rosto Köfte |
| Vişneli Tayfir | Sour Cherry Tayfir | Sour Cherry Trifle | tayfir is "trifle" written the Turkish way |
| Havuç Dilim Baklava | Carrot-Slice Baklava | Havuç Dilim Baklava (long wedge) | "carrot" names the shape; there is no carrot in it |
| Üzüm Hoşafı | Grape Compote | Raisin Compote | a hoşaf is made with dried fruit |
| Padişah Lokumu | Padişah Lokumu (Turkish delight) | Padişah Lokumu (milk pudding with coconut) | not Turkish delight, in the recipes found |
| Aside Tatlısı | Aside Dessert | Aside (flour and molasses pudding) | "Aside" alone reads as the English word |
| Fasulye Diblesi | Bean Diblesi (beans with bulgur) | Green Bean Dible (with rice) | dible is green beans cooked with rice; the Turkish ending had stayed on |
| Piliç Emense | Chicken Emense (with mushrooms) | Chicken Émincé with Mushrooms | emense is "émincé" written the Turkish way |
| Mütebbel | Mutabal | Mutabal (aubergine with yogurt and tahini) | no gloss |
| Islak Kek | Chocolate Wet Cake | Moist Chocolate Cake | "wet cake" was word for word |
| Hindistan Cevizli Muhallebi | Coconut Milk Pudding | Milk Pudding with Coconut | "coconut milk pudding" read as made with coconut milk |
| Salça Soslu Etli Mantı | Meat Mantı with Tomato Paste Sauce | Meat Mantı with Tomato Sauce | salça as a sauce is a tomato sauce |
| Salçalı Fırın Köfte | Baked Köfte with Tomato Paste | Baked Köfte in Tomato Sauce | salça as a sauce is a tomato sauce |
| Salçalı Köfte | Köfte with Tomato Paste | Köfte in Tomato Sauce | salça as a sauce is a tomato sauce |
| Bakliyat Çorbası | Pulse Soup | Legume Soup | "pulse" is hardly known in this sense |
| Bakliyat Salatası | Pulse Salad | Legume Salad | "pulse" is hardly known in this sense |

### Garnitür (15)

| Turkish | Old | New | Why |
|---|---|---|---|
| Çıtır Tavuk ve Sebze Garnitürü | Crispy Chicken with Vegetable Garnish | Crispy Chicken with a Side of Vegetables | garnitür is a side of vegetables, not a garnish |
| Çıtır Balık ve Sebze Garnitürü | Crispy Fish with Vegetable Garnish | Crispy Fish with a Side of Vegetables | garnitür is a side of vegetables, not a garnish |
| Nugget ve Sebze Garnitürü | Chicken Nuggets with Vegetable Garnish | Chicken Nuggets with a Side of Vegetables | garnitür is a side of vegetables, not a garnish |
| Izgara Köfte ve Sebze Garnitürü | Grilled Köfte with Vegetable Garnish | Grilled Köfte with a Side of Vegetables | garnitür is a side of vegetables, not a garnish |
| Kök Kanat ve Sebze Garnitürü | Chicken Drumettes with Vegetable Garnish | Chicken Drumettes with a Side of Vegetables | garnitür is a side of vegetables, not a garnish |
| Tavuk Döner ve Sebze Garnitürü | Chicken Döner with Vegetable Garnish | Chicken Döner with a Side of Vegetables | garnitür is a side of vegetables, not a garnish |
| Tavuk Kavurma ve Sebze Garnitürü | Pan-Fried Chicken with Vegetable Garnish | Pan-Fried Chicken with a Side of Vegetables | garnitür is a side of vegetables, not a garnish |
| İçli Köfte ve Sebze Garnitürü | İçli Köfte with Vegetable Garnish | İçli Köfte with a Side of Vegetables | garnitür is a side of vegetables, not a garnish |
| Fırınlanmış Sebze Garnitürü | Roast Vegetable Garnish | Side of Roast Vegetables | garnitür is a side of vegetables, not a garnish |
| Garnitürlü Tavuk Döner | Chicken Döner with Garnish | Chicken Döner with Sides | garnitür is a side of vegetables, not a garnish |
| İçli Köfte ve Garnitür | İçli Köfte with Garnish | İçli Köfte with Sides | garnitür is a side of vegetables, not a garnish |
| Garnitürlü Köfte | Köfte with Garnish | Köfte with Sides | garnitür is a side of vegetables, not a garnish |
| Garnitürlü Bulgur Pilavı | Bulgur Pilaf with Garnish | Bulgur Pilaf with Mixed Vegetables | garnitür is a side of vegetables, not a garnish |
| Garnitürlü Makarna | Pasta with Garnish | Pasta with Mixed Vegetables | garnitür is a side of vegetables, not a garnish |
| Garnitürlü Salata | Salad with Garnish | Salad with Mixed Vegetables | garnitür is a side of vegetables, not a garnish |

### Borani (6)

| Turkish | Old | New | Why |
|---|---|---|---|
| Kabak Borani | Courgette Borani (sautéed, with garlic yogurt) | Courgette Borani (with garlic yogurt) | one wording for every borani, and shorter |
| Semizotu Borani | Purslane Borani (sautéed, with garlic yogurt) | Purslane Borani (with yogurt) | one wording for every borani, and shorter |
| Havuç Borani | Carrots with Yogurt | Carrot Borani (with yogurt) | one wording for every borani |
| Ispanak Borani | Spinach with Yogurt | Spinach Borani (with yogurt) | one wording for every borani |
| Pazı Borani | Chard with Yogurt | Chard Borani (with yogurt) | one wording for every borani |
| Biber Borani | Peppers with Yogurt | Pepper Borani (with yogurt) | one wording for every borani |

### American spelling (7)

| Turkish | Old | New | Why |
|---|---|---|---|
| Kazandibi | Kazandibi (caramelised pudding) | Kazandibi (caramelized pudding) | American spelling |
| Karamelize Bisküvili Magnolia | Caramelised Biscuit Magnolia | Caramelized Biscuit Magnolia | American spelling |
| İki Renkli Muhallebi | Two-Colour Milk Pudding | Two-Color Milk Pudding | American spelling |
| Poğaça | Poğaça (savoury pastry) | Poğaça (savory pastry) | American spelling |
| Dereotlu Poğaça | Poğaça with Dill (savoury pastry) | Poğaça with Dill (savory pastry) | American spelling |
| Lazanya | Lasagne | Lasagna | American spelling |
| Sebzeli Lazanya | Vegetable Lasagne | Vegetable Lasagna | American spelling |

## Left for the owner

- **British food words.** The interface uses American spelling, and seven
  names now follow it. The dish names also use British words consistently:
  courgette (29 names before this audit), aubergine (24), mince (20),
  rocket (7), biscuit (5) and beetroot (3). These are different words, not
  spellings, so they stayed. An American reader would expect zucchini,
  eggplant, ground beef, arugula, cookie and beet.
- **Karnabahar Yemeği** is the vegetarian main (104 of 107 servings), but the
  list the university shows now has beef. The other 102 servings with a list
  have no meat. The name stayed "Cauliflower Stew".
- **Kekikli Misket Köfte** is the standard main, always beside a separate
  vegetarian one, but its list is the pea recipe of Vegan Misket Köfte. The
  list looks copied, so the name stayed "Mini Köfte with Thyme".
- **Patates Oturtma** and **Karışık Dolma** were served both with and without
  meat under one name, so their English names say neither.
- **Yaz Türlüsü** has no list. "With Meat" rests on its place in the menu and
  on Kış Türlüsü, whose list has beef.
- **Padişah Lokumu** was served once, in 2019, without a list. The recipes
  found are milk pudding rolled in coconut.
- **Piliç Forşmak** was served once and no recipe turned up, so "Chicken
  Forşmak" stayed.

## Afterwards: American food words (2026-12-30)

The owner chose American words, so that the names read like the rest of the
English site. 94 names changed: courgette to zucchini, aubergine to eggplant,
mince to ground beef (soy mince to ground soy), rocket to arugula, beetroot to
beet, broad bean to fava bean, gherkins to pickles and biscuit to cookie. The
lists above keep the words of the audit.
