# Offline generic food library (reference-foods@1)

_v0.9.3 · 2026-12-01._ A built-in library of 359 everyday foods that works without a network, on this server and later
inside the iPhone app. Code: `src/lib/nutrition/reference.ts`, data: `src/lib/nutrition/reference/ciqual.json`
(151 KB), build: `scripts/food-reference/`.

## 1. Choosing a source

Checked on 2026-11-30, each against its own licence text.

| Dataset | Licence and terms | Redistribution of a curated subset | Fit | Decision |
|---|---|---|---|---|
| **ANSES CIQUAL 2025** (France) | **Licence Ouverte / Open Licence 2.0 (Etalab)**, stated on the dataset record (doi:10.57745/RDMHWY, released 2025-11-19). Free reuse incl. commercial; the source must be credited | allowed with attribution | European; 3,484 foods, 74 constituents; French and English names; raw, cooked and preparation-specific foods are separate entries; per 100 g; a confidence code per value | **chosen** |
| USDA FoodData Central (USA) | public domain / CC0 1.0; USDA asks to be named as the source | allowed | very complete, but American foods and products | fallback, not used |
| NEVO online 2025/9.0 (Netherlands, RIVM) | own conditions: use only *unchanged*, cite source and version, free, must be replaced by newer versions | a curated subset with our own names is a changed dataset: not allowed without permission | Dutch names, very relevant | not used (would need RIVM's permission) |
| NUBEL (Belgium) | sold: database copies and licences for the online planner | no public open licence found | Belgian, very relevant | not used |

Sources: the CIQUAL dataset record on recherche.data.gouv.fr (licence field "etalab 2.0"); the former data.gouv.fr page
("Licence Ouverte / Open Licence", superseded by the record above); ANSES's citation notice for the CIQUAL table;
USDA FoodData Central download page; RIVM *Conditions of use NEVO online 2025 dataset*; NUBEL activity reports.

## 2. What is included

A curated selection (`scripts/food-reference/selection.ts`), chosen for fitness and meal preparation rather than size:

| Category | Examples | | Category | Examples |
|---|---|---|---|---|
| Poultry, meat | chicken breast raw / pan-fried, minced beef 5–20 % fat raw and cooked, steak, pork tenderloin, turkey | | Bread, cereals | wholemeal, multigrain, rye, wraps, crispbread, muesli, granola |
| Sliced meats | cooked ham, turkey and chicken ham, dry-cured ham | | Potatoes | raw, boiled, oven, fries, mash, sweet potato |
| Fish, seafood | salmon, cod, pollock, hake, tuna fresh and canned, mackerel, shrimp, mussels | | Legumes, plant protein | chickpeas, lentils, beans (dry, cooked, canned), tofu, tempeh, seitan |
| Eggs | raw, boiled, poached, fried, scrambled, white, yolk | | Vegetables, fruit | about 100 common items, raw and cooked or frozen |
| Dairy, cheese | milks, yoghurts incl. Greek and high-protein, quark 0–8 %, cream, gouda, mozzarella, feta | | Nuts, seeds, fats | nuts, peanut butter, seeds, olive and other oils, butter, margarine |
| Grains | oats, rice (white, basmati, brown, parboiled) dry and cooked, pasta dry and cooked, couscous, quinoa, bulgur | | Cooking, drinks | flour, sugar, honey, sauces, condiments, coffee, tea, plant drinks |

Each entry has the CIQUAL French and English names, a Dutch name and search aliases (Dutch, English, French, common
Flemish words such as *hesp*, *ajuin*, *frieten*, *platte kaas*). The Dutch names and aliases are ours and only help
searching; they never change a value.

## 3. Values and rules

- **Unchanged values** per 100 g of edible portion: energy (EU Regulation 1169/2011, kcal), protein, carbohydrate,
  fat, saturated fat, sugars, fibre, salt; and, shown on the food's detail, sodium, potassium, calcium, magnesium,
  iron, zinc, vitamins C, D, B12, folate, cholesterol and water.
- **"-" (not analysed) → unknown** (`null`). It is never read as 0; day totals report it as missing, as for any food.
- **"traces" and "< x"** (below the limit of quantification) → 0 in totals, with the marker kept and shown
  ("traces", "< 0.5"). A negligible amount should not leave a day total unknown.
- In this selection every food has energy, protein, carbohydrate and fat; 10 secondary values are unknown.
- **Basis is 100 g**, also for drinks: CIQUAL publishes per 100 g. A drink logged in grams is exact; 1 ml ≈ 1 g is
  close for water-based drinks.
- **No serving sizes**: CIQUAL has none, so none are invented. Baseline remembers the amount you use per food (last and
  usual), which covers the same need.
- **Read-only**: a generic food cannot be edited or deleted. *Make my own copy* creates an ordinary custom food with the
  same values and a note naming the source; edit that instead. Favourites are stored separately
  (`generic_favourites`).
- **Snapshots**: logging a generic food stores its values with the entry, like any food, so a future data update never
  changes past days.

## 4. Attribution (shown in the app)

> Anses. 2025. Ciqual French food composition table. https://ciqual.anses.fr/ (doi:10.57745/RDMHWY). Licence Ouverte /
> Open Licence 2.0 (Etalab). Selection and Dutch names by Baseline; values unchanged.

It appears on the Foods page (About the data) and in each generic food's detail, and is stored in the JSON
(`source.attribution`).

## 5. Updating the data

ANSES publishes a new table every few years. To update:

1. Download the XML release from the dataset record (doi:10.57745/RDMHWY or its successor): `alim_*.xml`,
   `compo_*.xml`, `const_*.xml` (about 70 MB together) into a folder **outside the repository**, e.g. your scratch or
   download folder. Rename them to `alim.xml`, `compo.xml`, `const.xml`.
2. Run `npx tsx scripts/food-reference/build.ts <that folder>`. The build:
   - fails on any CIQUAL code in the selection that the new release no longer has, and on any value format it does
     not recognise (nothing is guessed);
   - writes `src/lib/nutrition/reference/ciqual.json` with the SHA-256 of the input files.
3. Update `version` and `released` in `build.ts` (the `source` block), review the JSON diff (values that changed a
   lot deserve a look), run `npm test` (`tests/unit/food-search.test.ts` checks the library), and commit the JSON,
   not the XML.
4. Note the update in the CHANGELOG. Diary entries logged before keep their old values (snapshots).

To add a food: find its code in the CIQUAL table (the build prints the counts), add one line to `selection.ts` with a
category, a Dutch name and aliases, and rebuild. Keep the library focused: foods you would actually log.

The 2025 build used these input checksums (also stored in the JSON):
`alim.xml`, `compo.xml` and `const.xml` from the 2025-11-03 export, published 2025-11-19.

## 6. Portability

The library is plain JSON imported by a pure module in `src/lib` (covered by the portability test), so the iPhone app
can ship it unchanged and search it on the device with the same ranking (`src/lib/nutrition/search.ts`).
