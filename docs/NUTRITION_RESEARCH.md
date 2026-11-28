# Nutrition data research (0.8.0)

_Researched 2026-11-28 from the development PC. Lookups were live requests to the public Open Food Facts API at no more than about 9 per minute. Everything here is public product data; no personal data was used or sent._

## Summary

- **Open Food Facts (OFF)** is the only free product database with meaningful Belgian coverage. Baseline uses it as the external provider: barcode lookup, and name search on request.
- **Pass 1 result:** of **85 barcodes recorded in Belgian supermarkets** (Open Prices price tags and receipts):
  - 81 were found (95 %);
  - 69 of those had calories plus protein, carbohydrate and fat (85 % of found);
  - 42 had all eight label values (52 %).
- **The sample is biased in OFF's favour.** Open Prices contributors also add products to OFF, so expect lower coverage for your own basket, especially fresh and butcher products. **Run `npm run food:coverage` on your own barcodes before you rely on it** (§3).
- **Weighed fresh products** (butcher, deli, cheese counter) cannot be covered by any database:
  - Their EAN-13 starts with 2, and the shop decides what the digits mean (an item number plus a weight or price).
  - Baseline never looks these codes up. You link the item number to a food once.
  - If your shop encodes the weight, Baseline can also read it from the label.
- **Fibre** is the value most often missing (23 of 69 otherwise complete products in pass 1). Missing values stay "unknown" in Baseline, never 0.
- **Accuracy could not be checked:**
  - No packaging was available to compare against, so no product was classified as "incorrect".
  - Baseline's plausibility checks only produce warnings.
  - The app labels OFF data as volunteer-entered and lets you correct it locally.

## 1. Providers

| Provider | Licence / cost | Belgian packaged products | Generic foods | Decision |
|---|---|---|---|---|
| **Open Food Facts** | free; data ODbL 1.0, contents DbCL 1.0, images CC BY-SA 3.0 | yes (see §3) | some | **integrated** (barcode lookup and search) |
| USDA FoodData Central | free, public domain (CC0); API needs a free api.data.gov key | no (US products) | yes (Foundation, SR Legacy) | not integrated: a key is a secret to manage and there are no Belgian products. Its downloadable CSVs could seed a generic-food list later. |
| CIQUAL (ANSES, France) | free download, open licence (Licence Ouverte / Etalab) | no | ≈ 3 000 generic foods (raw meats, rice, vegetables) | not in 0.8.0; best candidate for an offline generic-food list (roadmap R13) |
| NEVO (RIVM, Netherlands) | free but needs a user agreement; redistribution restricted | no | yes | not suitable to bundle in a public repository |
| Retailer websites (Delhaize, Colruyt, …) | terms do not allow automated use | — | — | not used; Delhaize answered an automated request with HTTP 403 |

The licence notes for USDA, CIQUAL and NEVO come from their published terms as known before this session. They were not re-fetched here and must be checked again before any integration.

### Open Food Facts rules Baseline follows

Verified on the OFF API documentation and terms pages, 2026-11-28.

- **Rate limits per IP:**
  - OFF allows 15 product reads and 10 searches per minute, and no search-as-you-type.
  - Baseline stays below that: at most 10 product reads and 6 searches per rolling minute.
  - Name search runs only when you press "Search Open Food Facts".
- **Identification:**
  - OFF asks for a custom User-Agent, `AppName/Version (contact)`.
  - Baseline sends `Baseline/<version> (self-hosted personal app)`, with no personal data by default.
  - You can add a contact under Nutrition → Targets & meals.
- **Licence and attribution:**
  - The database is ODbL; attribution goes to Open Food Facts with a link to openfoodfacts.org. Product images are CC BY-SA 3.0.
  - Baseline shows this attribution on product cards, the food page, the food library and the diary footer.
- **Caching:**
  - OFF recommends caching and bulk exports for offline use.
  - Baseline caches each looked-up product record (found: 30 days; "not found": 1 day).
  - Products you use are saved into your own library, which works offline.
- **"As is":** OFF gives no guarantee and the data is not for medical use. Baseline says the data is volunteer-entered and should be checked against the packaging.
- **Search:**
  - Full-text search is not part of the v2 API. Baseline uses Search-a-licious (`search.openfoodfacts.org`).
  - The filter `countries:"en:belgium"` works (verified); `countries_tags:` returns an error.

## 2. Method

- **Pass 1 (most independent sample available):**
  - Listed all Open Prices locations in Belgium (145) and grouped them by chain.
  - Collected barcodes from their price records: 846 food codes (Delhaize 448, Carrefour 317, Intermarché 39, Colruyt group 29, Lidl 8, Aldi 2, Albert Heijn 2, Jumbo 1; Spar and Buurtslagers had none).
  - Looked up a spread sample of up to 18 per chain live in OFF.
- **Pass 2 (own brands):**
  - For each store brand, OFF search was asked how many products carry the brand and are sold in Belgium.
  - Then 5 per brand were looked up.
  - These products are found by construction, so this pass measures completeness, not coverage.
- **Pass 3 (categories):** the same as pass 2, for skyr, quark, chicken fillet, minced meat, lasagne, vol-au-vent, bread, crisps, protein bars and milk.
- **Definitions:**
  - "Complete" = energy, protein, carbohydrate and fat per 100 g / 100 ml present.
  - "All 8" = complete plus saturated fat, sugars, fibre and salt.
- **Independent barcode list:** there was no source for one. Retailer sites refuse automated access, and real packaging was not at hand. That is why pass 1 uses Open Prices, whose price-tag and receipt photos make each barcode verifiable.

## 3. Results

### Pass 1: barcodes recorded in Belgian shops (85)

| Chain (Open Prices locations) | Sampled | Found | Complete kcal + macros | All 8 values |
|---|---|---|---|---|
| Delhaize | 18 | 16 | 15 | 7 |
| Carrefour | 18 | 16 | 15 | 11 |
| Colruyt group (Colruyt, Okay, Bio-Planet) | 18 | 18 | 17 | 11 |
| Intermarché | 18 | 18 | 11 | 5 |
| Lidl | 8 | 8 | 8 | 7 |
| Aldi | 2 | 2 | 0 | 0 |
| Albert Heijn | 2 | 2 | 2 | 1 |
| Jumbo | 1 | 1 | 1 | 0 |
| **Total** | **85** | **81** | **69** | **42** |

- **Not found (4):**
  - 0005615108066 (Delhaize), 0400357020778 and 5425035970169 (Carrefour);
  - **2263627013398**, an in-store code from Delhaize, which is expected because it is shop-specific.
- **Found but incomplete (12):**
  - Mostly products where nutrition is not mandatory or is rarely entered: wine, beer, coffee, eggs, herbs, chewing gum.
  - Also one Boni chocolate roll and one milk.

### Pass 2: store brands

| Brand (store) | Products in OFF, sold in Belgium | Complete / 5 | All 8 / 5 |
|---|---|---|---|
| Boni (Colruyt) | 3 307 | 5 | 1 |
| Everyday (Colruyt) | 433 | 4 | 2 |
| Delhaize | 5 982 | 5 | 2 |
| Carrefour | 1 484 | 4 | 2 |
| AH (Albert Heijn) | 115 | 5 | 4 |
| Jumbo | 578 | 5 | 3 |
| Milbona (Lidl) | 291 | 5 | 2 |
| Lidl | 605 | 4 | 1 |
| Aldi | 348 | 5 | 3 |
| Spar | 592 | 5 | 3 |
| Buurtslagers | **0** | — | — |

Counts are search matches (brand + country tags), not the share of a shop's range that is covered.

### Pass 3: categories (Belgium)

| Category | Sampled | Complete | Notes |
|---|---|---|---|
| Skyr | 5 | 5 | high-protein dairy is well covered |
| Platte kaas / quark | 1 | 1 | the Dutch term matched few products |
| Chicken fillet | 5 | 3 | **the 2 incomplete entries use in-store codes (prefix 2)**: someone scanned one weighed package |
| Minced meat | 5 | 2 | same issue (butcher products with in-store codes) |
| Lasagne | 5 | 4 | |
| Vol-au-vent | 5 | 4 | |
| Bread (volkorenbrood) | 1 | 1 | |
| Crisps | 5 | 4 | |
| Protein bars | 5 | 5 | all 8 values for all 5 |
| Milk | 5 | 5 | |

### Not measured, and why

- **Incorrect values:**
  - Checking them needs the physical packaging.
  - The appendix lists what OFF returned, so you can compare it with your own products.
  - Baseline's checks (stated energy vs the Atwater energy of the macros, sugars ≤ carbohydrates, saturated fat ≤ fat, mass ≤ 100 g) warn without changing anything.
- **Buurtslagers:**
  - There is no brand data in OFF.
  - Products are weighed at the counter. If labelled at all, they carry in-store codes that only that shop can interpret.
  - Supported by in-store linking (§4), not by a database.
- **Your own basket:**
  - Run `npm run food:coverage -- <barcode> …` or `npm run food:coverage -- --file list.txt`.
  - It prints, per barcode, found, complete and missing values, plus warnings.
  - It sends only the barcodes, stores nothing, and spaces requests 6.5 s apart.

## 4. Variable-weight and store-specific barcodes

- **The standard:**
  - GS1 reserves EAN-13 prefixes **20–29** for "restricted circulation" (in-store numbering). EAN-8 prefixes 0 and 2 are restricted too.
  - Each retailer chooses its own layout. Usually it is prefix and item number, then a price or weight field and check digits.
- **What Baseline does:**
  - These codes are **never sent** to any provider.
  - Baseline treats the first 7 digits as the item.
  - The first time, you create a food (or pick one) and the item number is linked. Every later label of that item opens that food.
  - If you confirm your shop encodes the weight in grams (the 5 digits after the item number match the printed weight), the amount is pre-filled from the label. This is never assumed, because some shops encode the price there.

## 5. Decision

- Building the full nutrition system is justified: packaged supermarket products, including own brands, are mostly present and mostly have calories and macros.
- The gaps are handled by design:
  - one-time manual entry from the label, then instant recognition;
  - local corrections;
  - in-store code linking;
  - "missing stays missing".
- The real test is your own basket (`food:coverage`) and a week of daily use.

## Appendix: per-barcode results

Product names and values from Open Food Facts (© Open Food Facts contributors, ODbL 1.0), retrieved 2026-11-28.

| Group | Barcode | Lookup | kcal + P/C/F | Missing values | Name on Open Food Facts |
|---|---|---|---|---|---|
| Open Prices · colruyt | 3023290096277 | found | complete | – | la laitiere rijstpap |
| Open Prices · colruyt | 3033491279706 | found | complete | fibre | Danette chocolat 125 g x 8 |
| Open Prices · colruyt | 41015445 | found | complete | fibre | marker cake |
| Open Prices · colruyt | 4711931037015 | found | complete | – | Mochi: Chocolate Flavor |
| Open Prices · colruyt | 5400141130416 | found | complete | – | BONI Ricotta |
| Open Prices · colruyt | 5400141243833 | found | complete | – | Fromage de chèvre |
| Open Prices · colruyt | 5400141266757 | found | complete | – | Lait sans lactose demi-écrémé |
| Open Prices · colruyt | 5400141298604 | found | complete | – | Gouda Jeune Everyday |
| Open Prices · colruyt | 5400141305487 | found | complete | – | Pistolets à l'épautre |
| Open Prices · colruyt | 5400141443622 | found | complete | satfat, sugars, salt | Fromage creux ail et fines herbes |
| Open Prices · colruyt | 5400141469622 | found | complete | – | Peanuts creamy |
| Open Prices · colruyt | 5400141562040 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | chocolade broodjes |
| Open Prices · colruyt | 5400141610116 | found | complete | salt | Tortelloni fromage |
| Open Prices · colruyt | 5400141835908 | found | complete | – | Tiramisu |
| Open Prices · colruyt | 54035850 | found | complete | – | Dark Raspberry |
| Open Prices · colruyt | 8009750928826 | found | complete | fibre | Peanuts in shell roasted organic |
| Open Prices · colruyt | 8436558316065 | found | complete | – | Riz trois délices |
| Open Prices · colruyt | 8718858612093 | found | complete | satfat, fibre | Sparkling water with a squeeze of organic fruit |
| Open Prices · aldi | 0097197003341 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | La Capelude |
| Open Prices · aldi | 5410138002244 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | (no name) |
| Open Prices · delhaize | 0005615108066 | **not found** | – | – | (no name) |
| Open Prices · delhaize | 2263627013398 | **not found** | – | – | (no name) |
| Open Prices · delhaize | 4003879110012 | found | complete | fibre | zeisner curry ketchup |
| Open Prices · delhaize | 5400111012339 | found | complete | fibre | Pousses de bambou en tranches à l'eau |
| Open Prices · delhaize | 5400112349106 | found | complete | fibre | Salade de blé |
| Open Prices · delhaize | 5400112525609 | found | complete | – | Saucisse Polonaise |
| Open Prices · delhaize | 5400113720294 | found | complete | salt | Confiture Framboise Bio |
| Open Prices · delhaize | 5400113749462 | found | complete | satfat, salt | Choco |
| Open Prices · delhaize | 5400117596864 | found | complete | – | Bio Butter |
| Open Prices · delhaize | 5400119578226 | found | complete | – | Dip pesto fromage |
| Open Prices · delhaize | 5400357015460 | found | complete | – | Aardbeien |
| Open Prices · delhaize | 5410146419232 | found | complete | – | (no name) |
| Open Prices · delhaize | 5412778000017 | found | complete | fibre | (no name) |
| Open Prices · delhaize | 5425029020016 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Taras Boulba |
| Open Prices · delhaize | 5949040201082 | found | complete | – | Baked Squeezed Pretzels |
| Open Prices · delhaize | 7622210996299 | found | complete | – | CÔTE D'OR Bloc puur hazelnoot |
| Open Prices · delhaize | 8006013997001 | found | complete | fibre | Lasagne e Cannelloni |
| Open Prices · delhaize | 8711327582125 | found | complete | fibre | (no name) |
| Open Prices · carrefour | 0400357020778 | **not found** | – | – | (no name) |
| Open Prices · carrefour | 3175681283497 | found | complete | fibre | VANILLA & CRANBERRY BAR |
| Open Prices · carrefour | 3560070427376 | found | complete | – | Biscuits Dégustation Chocolat noir |
| Open Prices · carrefour | 3560071260002 | found | complete | fibre | AVEC MORCEAUX Myrtilles sauvages |
| Open Prices · carrefour | 4001686518137 | found | complete | – | (no name) |
| Open Prices · carrefour | 5032722306530 | found | complete | fibre | Biona Organic Chocolate Hazelnut Spread |
| Open Prices · carrefour | 5400101072343 | found | complete | – | Carrefour Classic' Salade de Pommes de Terre Oig |
| Open Prices · carrefour | 5400101082090 | found | complete | – | Carrefour The Market Gran Ravioli Roquette & Gra |
| Open Prices · carrefour | 5400101096868 | found | complete | – | Carrefour Extra Café en Grains Dessert |
| Open Prices · carrefour | 5400101490727 | found | complete | – | Les Belges Choco Pâte à Tartiner Noir |
| Open Prices · carrefour | 5410138041939 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Espresso |
| Open Prices · carrefour | 5411188102809 | found | complete | – | Heidelbeere |
| Open Prices · carrefour | 5411188134985 | found | complete | – | not milk |
| Open Prices · carrefour | 5414359922152 | found | complete | – | CROKY Chips Bicky |
| Open Prices · carrefour | 5425035970169 | **not found** | – | – | (no name) |
| Open Prices · carrefour | 5711953163791 | found | complete | fibre | Vanilla Macchiato |
| Open Prices · carrefour | 8003753900520 | found | complete | – | Illy Espressokaffe Hel 250g 2yrs prod |
| Open Prices · carrefour | 8710398524157 | found | complete | – | max pickles flavour |
| Open Prices · intermarche | 3250390012573 | found | complete | – | Lait uht ecreme bt pack 6x1l |
| Open Prices · intermarche | 3250391196746 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Oeufs frais |
| Open Prices · intermarche | 3250392334147 | found | complete | – | CHORIZO ENTIER 200g FORT |
| Open Prices · intermarche | 3428271160068 | found | complete | fibre | Matin Léger Bio Sans Lactose |
| Open Prices · intermarche | 4008400240329 | found | complete | fibre | Kinder Überraschung |
| Open Prices · intermarche | 4030300022613 | found | complete | fibre | Vicks Blue Menthol Suikervrij Box |
| Open Prices · intermarche | 5400208005169 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Oeufs de poules |
| Open Prices · intermarche | 5400208005305 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | (no name) |
| Open Prices · intermarche | 5410041425000 | found | complete | – | Prince, Goût Lait/Choco |
| Open Prices · intermarche | 5410438046634 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Lait 0% |
| Open Prices · intermarche | 5414752104162 | found | complete | fibre | Croquettes De Fromage |
| Open Prices · intermarche | 5414752110156 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Crepes Apero Truffe |
| Open Prices · intermarche | 7610700947265 | found | complete | fibre | Alpin Fresh |
| Open Prices · intermarche | 7610700947340 | found | complete | fibre | Ricola Orange Mint S. S. En Box 20X50G |
| Open Prices · intermarche | 8002270015328 | found | complete | – | Eau minérale naturelle gazeuse 50cl PET |
| Open Prices · intermarche | 8710861994944 | found | complete | – | Carrero |
| Open Prices · intermarche | 87337396 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Italiaanse Kruiden |
| Open Prices · intermarche | 87337440 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Chewing gum Chlorophylle Flavour sugar free |
| Open Prices · lidl | 20005771 | found | complete | – | Whole Nut Milk Chocolate with Roasted Hazelnuts |
| Open Prices · lidl | 20047764 | found | complete | – | Pain campagne gris |
| Open Prices · lidl | 20053222 | found | complete | – | Guanciale |
| Open Prices · lidl | 20330743 | found | complete | – | Plant based no meat balls |
| Open Prices · lidl | 20593209 | found | complete | – | Marrons entiers |
| Open Prices · lidl | 20960551 | found | complete | – | ChipS hamburger |
| Open Prices · lidl | 3073781069259 | found | complete | fibre | Boursin Ail & Fines Herbes |
| Open Prices · lidl | 4056489375135 | found | complete | – | Mini Almond |
| Open Prices · albert heijn | 5202390016981 | found | complete | fibre | (no name) |
| Open Prices · albert heijn | 8718907768078 | found | complete | – | Proteïne pudding chocolade |
| Open Prices · jumbo | 5601151967478 | found | complete | fibre | Guarana |
| boni (Colruyt) | 5400141052282 | found | complete | fibre | Cookies cranberries |
| boni (Colruyt) | 5400141360646 | found | complete | fibre | Veggie Martino |
| boni (Colruyt) | 5400141249989 | found | complete | fibre | Chocolate cookies |
| boni (Colruyt) | 5400141138719 | found | complete | – | Jus orange kiwi |
| boni (Colruyt) | 5400141216165 | found | complete | fibre | Mélange de petits pains |
| everyday (Colruyt) | 5400141036848 | found | complete | – | pâte à tartiner aux noisettes |
| everyday (Colruyt) | 5400141267358 | found | complete | fibre | Yaourt aux fruits everyday |
| everyday (Colruyt) | 5400141186932 | found | complete | – | Filet de poulet |
| everyday (Colruyt) | 5400141096651 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Pistaches |
| everyday (Colruyt) | 5400141219906 | found | complete | fibre | Yaourt aux fruits |
| delhaize | 5400119550819 | found | complete | – | Quiche |
| delhaize | 5400111438474 | found | complete | fibre | Alaska pollock fillet |
| delhaize | 5400119549608 | found | complete | fibre | Soup veggie goulash |
| delhaize | 5400113667841 | found | complete | fibre | Hulie d'olive |
| delhaize | 5400113670131 | found | complete | – | Croquettes aux crevettes |
| carrefour | 5400101014244 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | (no name) |
| carrefour | 5400101245501 | found | complete | – | Salade Poulet Andalouse |
| carrefour | 5400101078185 | found | complete | fibre | Lunch Time |
| carrefour | 5400101256057 | found | complete | fibre | Huile de sesame |
| carrefour | 5400101169494 | found | complete | – | Melba toast |
| ah (Albert Heijn) | 8718906489486 | found | complete | – | Gevulde Tomatensoep met soepballetjes |
| ah (Albert Heijn) | 2302298003526 | found | complete | – | Runderrookvlees |
| ah (Albert Heijn) | 0778946728943 | found | complete | – | Pastasaus Basilico |
| ah (Albert Heijn) | 2293187002495 | found | complete | – | Galette Wit Bel |
| ah (Albert Heijn) | 2395304609225 | found | complete | sugars, fibre | Stir Fry Beef |
| jumbo | 96211715102695002733 | found | complete | fibre | Jumbo scampis marinés |
| jumbo | 8718452521036 | found | complete | fibre | crispy bacon |
| jumbo | 2369633004440 | found | complete | – | Gepaneerde varkenslapjes |
| jumbo | 8718452369980 | found | complete | – | Crunchy Muesli |
| jumbo | 8718452304653 | found | complete | – | Jumbo appelstroop |
| milbona (Lidl) | 20430511 | found | complete | – | Fromage |
| milbona (Lidl) | 55797573 | found | complete | fibre | Gouda jong jeune |
| milbona (Lidl) | 4056489656203 | found | complete | – | Grandioso double choc flavouf |
| milbona (Lidl) | 11187172 | found | complete | fibre | Gouda jeune tranches |
| milbona (Lidl) | 4056489248781 | found | complete | satfat, sugars, fibre, salt | PERZIK |
| lidl | 11226222 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | pain multilatérale |
| lidl | 40899534 | found | complete | – | Lasagne |
| lidl | 4335619198449 | found | complete | salt | Gevogelte Balletjes |
| lidl | 20976354 | found | complete | fibre | Mini meringues |
| lidl | 20982973 | found | complete | fibre, salt | Tagliatelles au romarin |
| aldi | 27033517 | found | complete | fibre | Soupe de potiron |
| aldi | 4068261063420 | found | complete | – | Rundsstoofvlees |
| aldi | 4068706630415 | found | complete | – | Olives vertes dénoyautées |
| aldi | 4061458075688 | found | complete | fibre | Handgelegter Kochschinken Wacholder |
| aldi | 27051832 | found | complete | – | Wellness Flakes |
| spar | 5400210075006 | found | complete | – | Baguettes blanches précuites |
| spar | 2952849903173 | found | complete | fibre | Salami pur porc noisettes |
| spar | 5400210092980 | found | complete | – | Mozzarela |
| spar | 5400210091303 | found | complete | – | Americain prepare |
| spar | 5400210110462 | found | complete | fibre | Jambon dégraissé magistral 300g |
| skyr (high protein) | 5400119538442 | found | complete | – | SKYR |
| skyr (high protein) | 5690527993609 | found | complete | fibre | SKYR Mangue |
| skyr (high protein) | 3023290027332 | found | complete | fibre | siggi's Skyr nature |
| skyr (high protein) | 4065019020445 | found | complete | – | SKYR |
| skyr (high protein) | 3250392712525 | found | complete | – | skyr nature 460g |
| platte kaas / quark | 5411863000185 | found | complete | fibre | Verse platte kaas Aardbei |
| chicken fillet | 0062000084565 | found | complete | fibre | Kipfilet |
| chicken fillet | 2952760007738 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | kipfilet half |
| chicken fillet | 5400141850444 | found | complete | – | Stukjes gebraden kipfilet |
| chicken fillet | 4056489365587 | found | complete | – | Blanc de poulet avec légumes de jardin |
| chicken fillet | 2003055018240 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Kipfilet |
| minced meat | 5414880002989 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Gehakt |
| minced meat | 2951636402899 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | vark gehakt |
| minced meat | 5400141278781 | found | complete | fibre | Gehakte Spinazie met room |
| minced meat | 8717703722352 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Gebraden gehakt |
| minced meat | 8718452876235 | found | complete | – | Varken Runds gehakt |
| prepared meal: lasagne | 28436188 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | Lasagne |
| prepared meal: lasagne | 5400101100022 | found | complete | – | Carrefour Extra Lasagne Bolognaise |
| prepared meal: lasagne | 4015537270365 | found | complete | – | Lasagneblätter glutenfrei |
| prepared meal: lasagne | 5400141433791 | found | complete | – | lasagne |
| prepared meal: lasagne | 5400141726169 | found | complete | – | Lasagne Bolognese |
| prepared meal: vol-au-vent | 5411211412936 | found | complete | fibre | Vol au vent |
| prepared meal: vol-au-vent | 2952431503903 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | salami au poivre |
| prepared meal: vol-au-vent | 5400141445497 | found | complete | – | Toast au froment |
| prepared meal: vol-au-vent | 5400113684107 | found | complete | fibre | Vol au vent |
| prepared meal: vol-au-vent | 5414807005802 | found | complete | fibre | Vol-au-vent |
| bread | 8710400313984 | found | complete | – | Volkorenbrood |
| snacks: chips | 14285743 | found | **incomplete** | kcal, protein, carbs, fat, satfat, sugars, fibre, salt | chips |
| snacks: chips | 5053990139545 | found | complete | – | Pringles hot and spicy |
| snacks: chips | 5425033155216 | found | complete | – | Chips de Madrid Jalapeño |
| snacks: chips | 4068261018130 | found | complete | – | chips |
| snacks: chips | 5400141342420 | found | complete | fibre | Chips paprika |
| protein bar | 5430000532648 | found | complete | – | Protein bar |
| protein bar | 8718836394621 | found | complete | – | Protein Bar Muscle Mass |
| protein bar | 8721325654960 | found | complete | – | Protein Bar Pistachio White Chocolate |
| protein bar | 8410076610737 | found | complete | – | Barre de céréales protéinés |
| protein bar | 8719881014342 | found | complete | – | Vegalicious protein bar |
| milk | 5400141269512 | found | complete | – | Halfvolle melk |
| milk | 4056489984993 | found | complete | – | Halfvolle Melk |
| milk | 5400119622394 | found | complete | – | Melk halfvol |
| milk | 5410438046443 | found | complete | fibre | halfvolle melk |
| milk | 20919801 | found | complete | fibre | 25.06. 0861 Milbona Houdbare halfvolle melk 1,5% |
