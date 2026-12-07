# Changelog

## 1.0.0-rc.12 — 2026-12-07 (every ring smooth and continuous)
- **Cause of the dotted ring on Today:** the score ring (`src/ui/charts/Ring.tsx`: recovery, sleep score, goals,
  cardio target) drew its track as a `2 6` dash pattern with round ends whenever there was no value (calibrating,
  no data, a clock goal not yet met, no target): a circle of dots. Its arc was a dash pattern with a CSS draw-in.
- **Fix:** the score ring is drawn like the nutrition rings (rc.10): solid neutral track, one continuous arc computed
  from value ÷ max, clockwise from 12 o'clock, flat ends (exact for every percentage), a complete circle from
  99.99 %. No value or zero: only the smooth neutral track. No dash pattern, animation or script. Colours, gradient,
  glow, sizes, values and labels unchanged. The week-strip day rings use the same drawing.
- **Audit:** every circular indicator checked. The Goals history marker for "in progress" was a dashed circle; it
  is now a half-filled dot (met = filled, missed = hollow, no data = faint, as before). An unused older ring in
  `charts/simple.tsx` was removed. Dashed chart guide lines and "no data" boxes are not rings and are unchanged.
- **Nutrition rings unchanged** (confirmed on the iPhone in rc.11). The temporary Ring test page (rc.10) is removed.
- Tests: unit tests for the score ring (no dash pattern; exact arcs at 1–99 %; full at 100 % and above; neutral
  track for no data, zero, NaN); PWA test on Today, Sleep, Goals, Cardio and Nutrition: no dashed circle anywhere.

## 1.0.0-rc.11 — 2026-12-07 (sheets scroll by touch; Save always reachable)
- **Root cause:** every bottom sheet was draggable as a whole (swipe down to close). For a vertical drag Motion sets
  `touch-action: pan-x` on the sheet, which switches off vertical touch scrolling inside it. A mouse wheel still
  scrolled (so the desktop tests passed), but on the iPhone a sheet taller than the screen could not be scrolled:
  in Targets & meals the Save button was out of reach, targets were never saved and the rings had nothing to fill.
  Measured in Chromium at 402 × 874 with real touch events: rc.10 sheet 0 px, rc.11 sheet 285 px.
- **Fix (one shared component, `Sheet` in src/ui/controls.tsx):** the sheet is a fixed header (handle and title,
  where swipe-down-to-close now starts) above a body that scrolls natively. The sheet fits the part of the screen
  above the iPhone keyboard (`visualViewport`) and a focused field is scrolled into view.
- **Sticky Save:** forms in sheets put their main button in `SheetFooter`, which stays at the bottom of the visible
  sheet above the safe area and keyboard (Targets & meals, food entry edit, add to diary, quick calories,
  new/edit food, goals, supplements, weight phase, workout label, weekly split, Customise Today). Content scrolled
  into view stops above it (scroll padding). Outside a sheet the footer is an ordinary block.
- **Audit:** all ~40 sheets get the scrolling fix. Full pages had no overflow lock or fixed height and keep 120 px
  plus the safe area clear of the floating tab bar.
- **Tests:** tests/app-pwa/sheets.spec.ts at exactly 402 × 874 and 402 × 538 (keyboard open), both themes: touch
  swipe scrolls the sheet, every button in five form sheets is on screen and not covered, Save is visible without
  scrolling, saved targets update the rings on Nutrition and Today at once and survive a relaunch.
- Unchanged: design, data, calculations, settings, backups, sync. The temporary ring test page stays until the
  rings are confirmed on the iPhone.

## 1.0.0-rc.10 — 2026-12-03 (nutrition rings drawn from the value; temporary ring test)
- **Root cause (rc.9):** the ring's arc was a dash pattern whose first render was always empty (dash offset = the
  whole circumference); it only filled when a script ran after the page loaded and a 700 ms transition finished.
  Rendered without that step (checked in WebKit and Chromium), every ring is empty. Values and targets were
  correct (the same numbers are in each ring's accessible label).
- **Fix:** the arc is now an SVG arc path computed from eaten ÷ target, clockwise from the top: 0 % empty, 25 % a
  quarter, 50 % half, 75 % three quarters, from 99.99 % and above 100 % a complete circle without a gap (the excess
  stays in text). Flat ends so small values are exact. No dash pattern, transition, animation or script.
  The share is one shared function (`ringFraction`) used by Today, Nutrition and the ring test.
- **Temporary ring test** (Settings → App → Ring test; /nutrition/ring-test): all four rings at 0, 25, 50, 75, 99,
  100 and 125 %, the same values drawn four ways (new, rc.9, dash static, conic gradient), and today's own values with
  the exact fraction each ring receives. Shown on the device only. Removed once confirmed.
- Tests: geometry and normalisation unit tests; end-to-end checks that the calorie ring draws exactly eaten ÷
  target and follows logging, editing and deleting; the ring test page in the iPhone app build.
- Not yet confirmed on the physical iPhone.

## 1.0.0-rc.9 — 2026-12-03 (cleaner nutrition rings)
- **Solid rings:** the calorie and macro rings on Nutrition and Today are now a solid neutral track with one solid arc
  (new `ProgressRing`), filled by eaten ÷ target. The dotted look came from the old shared ring drawing a dashed
  track whenever there was no progress value (no target), and from a dot-sized arc at 0.
- **Edge cases:** no target → only the solid track and "No target" (calories also "kcal eaten"); 0 eaten → empty
  track, everything left; nothing logged with a target → the whole target left; over → a full ring and "… over".
- No gradient or glow on these rings; the arc grows in smoothly (a plain stroke-dashoffset transition, reliable in
  Safari). Calculations, colours and the rest of the pages are unchanged; other score rings are untouched.
- Tests: tests/unit/nutrition-rings.test.ts (no dashes, fill fractions, over, no target, zero, nothing logged).

## 1.0.0-rc.8 — 2026-12-03 (simpler food logging, nutrition rings)
- **Simpler logging:** no time field and no eaten/planned choice. Every entry you add counts for its day: search,
  barcode scan, quick calories, recipes, saved meals, copies and daily routines (a routine's food now counts too;
  supplements from a routine are still only scheduled). Editing amount, meal and day, and deleting, work as before.
- **Entries planned with an earlier version are kept and never counted silently:** no schema change and no rewrite.
  They are marked "Planned earlier, not counted" in the diary; open one to **Count it** or delete it, and the
  Nutrition page lists the days that still have them. Copies of one count where they land.
- **Rings for calories and macros** on Today and Nutrition: one calorie ring (calories left; eaten / target underneath)
  and three macro rings (eaten; of target; left or over). Missing targets show an empty track, not a share; over a
  target the ring is full and the excess is named. Concept D surfaces, typography and navigation unchanged.
- Tests: 9 new integration tests (tests/integration/diary-simplified.test.ts), also on the iPhone database engine.

## 1.0.0-rc.7 — 2026-12-03 (header: the configuration verified on the iPhone)
- **No spacing change:** on rc.6 the owner found the top text sharp with 0 px extra space. The display test showed
  the installed app kept the translucent status bar (iOS remembered the style from when the icon was added), so the
  verified configuration is translucent + 0 px.
- **Status bar back to black-translucent for every install**, so new installs match what was verified (rc.6 asked
  new installs for the untested opaque bar). The opaque bar remains a display-test switch for comparison. The rc.6
  theme colours stay. Concept D is unchanged. The display test stays until the owner confirms the header for good.

## 1.0.0-rc.6 — 2026-12-03 (status bar for the blurred header; not yet verified on the iPhone)
- **Opaque status bar:** the iPhone app now asks iOS for the default (opaque) status bar instead of black-translucent.
  The owner's ruler test (rc.4 display test) showed the blur depends on the height on screen, about 0–90 px with a
  62 px safe area, and affects our topmost layer too, so it is most likely applied by iOS under a translucent status
  bar. With an opaque bar the page starts below the status bar, so the compact Concept D layout stays as it is and no
  extra space is added. Light/dark theme colours (`theme-color`, manifest) updated to the Concept D backgrounds
  (#f2f2f4 / #000000). The header issue stays open until the owner confirms it on the iPhone.
- **Display test:** a readout of which status bar iOS actually applied (opaque: top safe area 0); a
  "Status bar: translucent (rc.5)" switch for comparison; "Space above the header" in 2 px steps (0–48 px), replacing
  the fixed 40/80 px switches, to find the smallest sharp offset if the opaque bar does not take effect. The
  "first header line" reading is now measured in page coordinates (rc.4/rc.5 showed −239 px when Settings was
  scrolled).
- The feasibility deployment and the Windows app are unchanged.

## 1.0.0-rc.5 — 2026-12-02 (Concept D redesign)
- **New design throughout Baseline** (the owner's choice from four prototypes): neutral white/grey and black/charcoal
  surfaces, one indigo action colour, domain colours only where they mean something, a clear hierarchy between the
  focal card, secondary cards and grouped lists, iOS-style rows, rounded numbers and a compact floating Liquid Glass
  tab bar with an edge highlight. Every page uses the shared tokens and components (docs/DESIGN_SYSTEM.md).
- **Today:** a week strip; a focal card (recovery with readiness, sleep and load with a wearable; nutrition without);
  quick actions for weight, water and supplements; Today customisation and saved layouts kept.
- **Nutrition:** the week strip, "Calories left" with a compact bar per macro, and Log food / Scan / Favourites at
  the top of the diary.
- **Week strip indicator** is explained in place and can be changed: calories, protein or weigh-ins (setting
  `weekStrip`, included in backups).
- **Readability:** the date above titles is sentence case on its own line; status colours checked in both themes.
- No change to calculations, data, sync, security, backups or updates. Training shows only what Baseline records.
- The blurred-header investigation continues separately (rc.4 display test); not claimed fixed.

## 1.0.0-rc.4 — 2026-12-02 (display test for the blurred header; no new functionality)
- **Settings → App → Display test** (iPhone app only): switches that each remove or change one layer of the rendering
  pipeline (glass blur, ambient light, status-bar backing, opaque status-bar area, entrance animations, page
  transitions, header offset 40/80 px, font smoothing, tab bar, status-bar style), a ruler at the top of the screen and
  a readout of what iOS reports (safe-area inset, window, Home Screen mode). All off by default; stored on the device
  only. Purpose: find the actual cause of the blurred first line on the physical iPhone (rc.3's spacing did not fix it).
- Fix: the on/off switches in Personalize Baseline drew their knob outside the track (one shared `Switch` now).

## 1.0.0-rc.3 — 2026-12-02 (Baseline adapts to you; iPhone header fix)
- **With or without a wearable.** A new installation starts with a short onboarding with three starting points:
  - **Health & fitness:** with a compatible wearable (Fitbit or another device that syncs to Google Health);
  - **Nutrition & weight;**
  - **Fitness & lifestyle:** no wearable.

  Google is optional. Everything can be changed later in **Settings → Personalize Baseline**, part by part:
  - wearable health, training, nutrition, daily routines (need nutrition);
  - supplements, hydration, weight, journal, goals and reports.
- **Navigation and Today follow your choice.** Today, Progress and the tabs are adapted; for example, without a wearable the tabs are Today · Nutrition · Weight · Progress and there are no empty recovery rings. Turned-off pages explain themselves and can be turned back on in one tap (bookmarks keep working).
- **Nothing is ever deleted** by turning a part off. Previously synced data stays visible while Google is disconnected.
- **Existing installations are unchanged:** without a saved choice everything stays on, and saved Today layouts are kept. The choice travels with backups, restore and the Windows migration (it is a setting).
- **iPhone:** the first line of each page (date, back label) now sits clearly below the status bar, with a calm backing behind the status bar for content that scrolls under it. Reported as blurred on the iPhone; to be confirmed on the device.
- Logic: [features@1](../src/lib/features.ts) (pure, shared by Windows and the phone), with unit, integration and end-to-end tests.

## 1.0.0-rc.1 / rc.2 — 2026-12-01 (Baseline as a standalone iPhone app: release candidates)
Baseline runs as an installable web app (PWA) at https://baseline-healthapp.github.io/, independent of the Windows PC.
v1.0 is declared only after the owner's iPhone acceptance tests ([PWA_ACCEPTANCE](PWA_ACCEPTANCE.md)).

- **The same app, on the phone:** Baseline's own pages, API routes, calculations and Google sync run unchanged in the
  browser's database worker (SQLite on the phone's private storage). Parity: the integration tests pass against it
  (407; 6 Windows-only file tests skipped). Details: [PWA_MIGRATION](PWA_MIGRATION.md).
- **Phone Settings:** Google sign-in from a tap (access about an hour, kept in memory only), automatic sync while the
  app is open, first-import depth, progress, updates with Restart, storage, encrypted backups to Files, restore with
  confirmation, CSV export, delete-all.
- **One Google account per Baseline:** a different account is refused, so records never mix (friends and family each
  use their own phone and account).
- **Windows → iPhone:** `npm run pwa:export-iphone` (encrypted; keeps the account binding, never tokens or secrets).
- **Releases:** built from a tag in this repository by `baseline-healthapp/baseline-healthapp.github.io`, tested on that
  tag, deployed only after the owner's approval. rc.2 carries the default Google client ID from the release variable.
- Install and Google setup: [PWA_INSTALL](PWA_INSTALL.md).

## 0.9.3 — 2026-12-01 (Nutrition: generic foods, faster logging, daily routines, supplements)
On a normal day: apply your usual routine, adjust what changed, tick off supplements. No AI, no subscription, no new paid service; everything personal stays local. Tap counts before/after: [UX_ARCHITECTURE §6](UX_ARCHITECTURE.md).

### Offline generic foods
- **359 everyday foods** (meat, fish, eggs, dairy, grains, bread, potatoes, legumes, vegetables, fruit, nuts, oils, cooking basics) from the **ANSES-CIQUAL 2025** French food composition table. Licence checked: Licence Ouverte 2.0, reuse with attribution. The Dutch (NEVO) and Belgian (NUBEL) tables were not usable under their terms. Details: [FOOD_REFERENCE](FOOD_REFERENCE.md).
- Raw, cooked and prepared are separate foods. Values are copied unchanged per 100 g; "not analysed" stays unknown; "traces" and "< x" are marked. Micronutrients and the source are shown in the food's detail.
- Generic foods are read-only: favourite them, log them like any food, use them as recipe ingredients, or make your own editable copy.

### Search and logging
- **One search for everything local:** your foods, generic foods, recipes, saved meals and products seen before, ranked by relevance, your own usage, recency and favourites. Each result is labelled. Dutch, English and French names; accents, case and small typos don't matter; partial words and barcodes work. Open Food Facts still only on request.
- **➕ on a result logs the amount you use most**; the amount picker offers *Usual* and *Last*.
- **Undo** right after adding.

### Daily routines
- Save a day (or build one) as a routine: all meals, foods, amounts, units and supplements. Rename, edit amounts, duplicate, delete, favourite, see totals.
- **Weekdays:** e.g. Training day on Mon/Wed/Fri, Rest day on the other days. Today and Nutrition offer the routine of the day with one Apply.
- **Applying is safe:** planned food by default (eaten only on request, never for a future day); a day with food asks first (add, replace planned, cancel); the same routine twice asks for confirmation; undo; the day is never marked complete. Editing a routine never changes logged days, and vice versa.

### Supplements
- Your own supplements: dose and unit (g, mg, µg, IU, capsule, tablet, scoop …), time of day, weekdays, note. Nothing is suggested.
- Daily checklist: taken (with the actual dose), skipped, undo, mark all as taken (with confirmation). 4-week adherence.
- The journal's "Supplements" habit fills itself in. Optional calories and macros per dose count in your intake only if you switch that on (avoids double counting).

### Data and privacy
- Migration `0006_routines_supplements` adds eight tables only; existing data is untouched (tested upgrading a 0.9.2 database). Backup, restore, export and delete-all include them.

### Testing
- New: search ranking and generic library (unit), routines, supplements, generic foods, export/delete (integration), the 0.9.2→0.9.3 upgrade, and an E2E walk-through with accessibility checks. Search latency (`scripts/perf/search-bench.ts`, fictional 1-year database with 1,512 foods + 359 generic): **14–25 ms median, ≤ 33 ms p95** per query, barcode under 2 ms ([PERFORMANCE](PERFORMANCE.md)).
- Fixed during testing: recipe ingredient search showed no results after the search change; it now uses the unified search (generic foods included).

## 0.9.2 — 2026-11-30 (Performance and architecture preparation)
Measured, not assumed: fictional stress databases of 30 days, 90 days, 1 year and 3 years (up to 32 million heart-rate samples), before and after each change. Every optimisation returns exactly the same results; the proofs are listed with each item. No feature, calculation, data format or security control changed. Measurements: [PERFORMANCE](PERFORMANCE.md).

### Faster and lighter
- **Sync writes no longer grow memory.** Each heart-rate sample, observation and daily value prepared a new SQLite statement whose native memory lingered (about 5.5 KB per row: 1.1 GB after writing 30 days of heart rate). They now reuse one statement per row shape: **18× faster** and flat memory. Proof: `tests/integration/store-upsert.test.ts` against the previous upserts.
- **After each sync, no full heart-rate scan.** Finding days that still need derived values read the date of every sample (seconds at a year of data, blocking the server). It now checks only days without derived values, using the index. Proof: `tests/integration/derive-dates.test.ts`, `scripts/perf/derive-dates-check.ts`.
- **Health page:** the latest value of each measurement is read from the last 14 days first, and from 90 days only when needed: 458 → 104 SQL statements per page.
- **Health monitor and sleep metrics:** sleep-time vitals are read with one query instead of one per night (103 → 14 statements), and a page that needs the same nights several times loads them once.
- **Today and Sleep:** the earliest-date lookup uses the indexes instead of scanning.
- Output identity: `scripts/perf/snapshot.ts` compares every read model before and after on the stress databases. Identical except the removed, unused `days` field of the Health index.

### Navigation
- **Journal and Goals opened from a Today card go back to Today again**, as in v0.9.0. From Progress they still go back to Progress. Found by the v0.9.1 regression review ([UX_ARCHITECTURE §5](UX_ARCHITECTURE.md)): no page became unreachable; Goals is one tap further on the default layout (accepted).

### Architecture (preparation for the iPhone app)
- **DataPort proof of concept:** a small async interface (`src/lib/port.ts`) with a server adapter and a client adapter, used by the weight history screen (read) and the morning weigh-in (write). The screen is a pure component (`src/screens`). Rendered pages and API responses are byte-identical before and after. No Capacitor or native dependency in the web app. Details and decisions: [NATIVE_MIGRATION §2a](NATIVE_MIGRATION.md).

### Tooling
- `scripts/perf/*`: stress databases (`SEED_STRESS=1`), read-model profiler, HTTP and browser benchmarks (iPhone profile, 4× CPU throttle, network blocked), bundle size, write benchmark, output snapshots. See [TESTING](TESTING.md).

## 0.9.1 — 2026-11-29 (Information architecture and UX overhaul)
Calmer and more logical: show what matters first, keep everything one tap away. No features were added or removed, and no calculation, data format or security control changed. Audit, sitemap and before/after page lengths: [UX_ARCHITECTURE](UX_ARCHITECTURE.md).

### Navigation
- **Five tabs with one purpose each:** Today · Health · Training · Nutrition · **Progress**.
  - Sleep moved into Health.
  - The new Progress hub gathers weight, calendar, trends, reports, weigh-in history, goals, journal and body & energy.
  - Settings stays behind the gear on Today.
- **All routes keep their URLs.** Back links lead to the right hub.

### Today
- **It answers "how am I doing" and "what do I do today":**
  - overview (sleep time under its ring, readiness in one line with signals one tap away);
  - **one-row morning weight** (one line once logged);
  - nutrition with a water row;
  - **today's training** (planned session + recorded workouts);
  - journal.
- Last night, goals, activity, vitals, favourites and a separate water card are optional, and off in the new default.
- **Your saved layout is kept.** **Customise Today → Recommended layout** applies the new one.

### Progressive disclosure
- **Health:** a summary, 6 key vitals against your normal, and all 68 measurements behind one disclosure. Page length 6.2 → 1.3 screens.
- **Sleep:** the overview and tonight's bedtime first. Stages, overnight charts, score breakdown, comparison, history, bed times and vitals during sleep are titled disclosures with a one-line summary. 5.1 → 1.8 screens.
- **Training:** history comes first; plan and cardio as a grouped list; load and zones collapsed.
- **Weight:** secondary statistics and past phases collapsed; the explanation moved into Method.
- **Trends:** one disclosure per group. 5.2 → 1.7 screens.
- **Nutrition diary:** Trends and Foods in the header; micronutrients collapsed; the "More" list removed.

### Design system
- **Glass is used selectively:** one primary card per page, the tab bar, pills and sheets.
- **Calmer secondary cards:** everything else is a solid `surface`.
- **New pieces:** a `Disclosure` component and documented rules for hierarchy, type, spacing, radii, colour, buttons and states ([DESIGN_SYSTEM](DESIGN_SYSTEM.md)).

## 0.9.0 — 2026-11-28 (UI and UX polish)
A visual and usability pass over every page, from screenshots at three iPhone sizes (SE 375 pt, 15 Pro 393 pt, 15 Pro Max 430 pt) in both themes. Nothing was removed, and no working page was redesigned.

### Daily flows
- **Today's default order follows the morning:** recovery → last night → morning weight → food → water → goals → workouts → activity → vitals → journal.
  - Favourites are hidden by default because they repeated the vitals; turn them on in Customise Today.
  - A layout you have already saved is kept as it is.
- **The Water card on Today** shows only the total and quick-add buttons; entries are listed on the Nutrition page.
- **Sync pill** shows just "4 min ago" (with the sync icon) and stays on one line.

### Fixes found in the audit
- **Regression from 0.8.0:** the **Trends** and **Reports** tiles were missing from Health. 0.8.0 moved Trends out of the tab bar, but a text replacement silently missed on Windows line endings. Trends is reachable again and has a back link to Health.
- **iPhone SE:**
  - The three Today rings overlapped. They now scale to the width (`Ring fluid`), and the loading skeleton does too.
  - The nutrition summary was squeezed: the ring is smaller, labels no longer run into values, and the explanation moved below.
  - "+?" became "≥ 110 g" (at least, with a spoken explanation).
  - Weight stat labels are shortened ("7-day avg", "Prior week", "Change").
  - Report rows show the full metric name on its own line instead of "Re…".
  - The planner's similar-workout tables fit without sideways scrolling.
- **Charts:** date labels adapt to the chart's width (about 60 pt each), so they no longer overlap on small phones.
- **Segmented controls with more than five options** (calendar) scroll sideways with readable labels and keep the selected one in view.

### States, keyboard and touch
- **New error page:** "This page could not load", with Try again and Today. It never shows error details, which could contain data.
- **New not-found page:** for deleted foods, workouts or recipes.
- **Sheets:** focus returns to the button that opened a sheet, for keyboard and VoiceOver.
- **Touch targets:** small icon buttons (sheet close, date arrows, meal menu) keep their look but get a 44 pt touch target (`.hit`).

### Tests
- E2E: two waits are made robust. The food page's first compile in dev can take more than 5 s. The weight dashboard label was renamed.

## 0.8.1 — 2026-11-28 (Stability and validation)
No new features. It validates the whole app and fixes what that found, as the first step on the road to v1.0 (a standalone iPhone app).

- **Validation on fictional stress databases** ([VALIDATION](VALIDATION.md)):
  - every page read model (100+, from `allViews()`) runs on an empty database, incomplete Fitbit data, duplicate measurements, missing nutrition values, both DST days, and a database from every earlier schema version upgraded to the current one;
  - missing stays `null` and duplicates are counted once.
- **Fix — `interval-sum@2`:**
  - Daily steps, distance, energy, floors and zone / active minutes now use one source per day (reconciled first). The daily timeline uses the same rule.
  - Before, a second source for the same stream (re-import, older rows, phone + band) would have been added on top.
  - Real data was not affected (sync stores only the reconciled stream), but the code no longer depends on that.
- **`npm run check:analytics`:**
  - now runs every page read model, including monitor, calendar, timeline, planner, weight and nutrition;
  - prints a **data-quality report** with counts only: integrity check, migrations applied vs shipped, duplicate sources, overlapping sleep or exercise sessions, heart-rate vs step days, orphaned rows, foods and diary entries without calories, planned food left in the past.
- **Real-data checklist** for the production PC (backup first): [VALIDATION §2](VALIDATION.md). **Real-data validation is still pending**: the production PC is not reachable from the development PC.
- **Tests:** E2E fix: the 0.7.1 weight test no longer fails when the demo's observed rate rounds to the target.

## 0.8.0 — 2026-11-28 (Nutrition & barcode scanning)
Baseline gets a free, private food diary. Product data comes from Open Food Facts; your diary, foods and recipes stay on your server. No AI, no paid services, no accounts.

### Research
- **Coverage tests:** live tests of Belgian product coverage with real barcodes, [NUTRITION_RESEARCH](NUTRITION_RESEARCH.md).
  - Of 85 barcodes recorded in Belgian shops, 81 were found and 69 had calories and macros.
  - Store brands of Colruyt (Boni, Everyday), Delhaize, Carrefour, AH, Jumbo, Lidl, Aldi and Spar are present.
  - Buurtslagers has none.
- **Fresh and butcher products:** their in-store (prefix 2) codes are shop-specific and handled by linking, not by any database.
- **Tool:** `npm run food:coverage` checks your own products.

### Barcode scanner
- **Formats and camera:** EAN-13, EAN-8, UPC-A and UPC-E from the iPhone rear camera or a webcam, with a scanning window and torch where the camera supports it.
- **Reliability:** a code is accepted only after the same valid code is read twice. The scanner then pauses, so nothing is logged twice by accident.
- **Camera lifecycle:** the camera stops when the sheet closes, the tab is hidden or a code is accepted.
- **Fallbacks:** typing the number, or a photo of the barcode. Both work without HTTPS; live camera needs Tailscale HTTPS.
- **Decoder:** the native BarcodeDetector where available, otherwise ZXing (Apache-2.0, pure JavaScript). The decoder is replaceable by a native Capacitor plugin.
- **Permissions-Policy:** changed only for the camera (`camera=(self)`).

### Food lookup and library
- **Lookup order:** your library → local cache → Open Food Facts → enter from the packaging.
  - Only the barcode or your search words are sent, within OFF's rate limits.
  - Provider data is validated and cleaned.
  - Product images are fetched and served by Baseline.
  - Attribution (ODbL, CC BY-SA) is shown.
- **Library:**
  - Custom foods, saved products, favourites, recent and frequent foods with your last amount (one-tap re-log).
  - Search by name, brand or barcode; it works offline.
  - Duplicate barcode and name detection.
- **Corrections:** correct a product locally (fields marked "corrected"; the OFF record is kept; refresh keeps your corrections; reset restores them).
- **In-store codes:** link a butcher or deli code's item number once, optionally reading the weight from the label.

### Food diary (`/nutrition`, new tab; Trends moved into Health)
- **Meals:** Breakfast, Lunch, Dinner and Snacks, renameable, up to 8. Each meal shows its foods, amounts, kcal, P / C / F and totals.
- **Logging:** add by scan, search, recent, favourites, recipe, saved meal, quick calories or a new food. Amounts in g, ml or servings, with an optional time.
- **Editing:** edit amounts, move between meals or days, mark eaten or planned, copy to today, delete.
- **Copying:** copy a meal from another day ("Same as yesterday"), copy a meal to a day, or copy the day before.
- **Planned food:** future days are planned by default and never counted as eaten.
- **Snapshots:** every entry keeps a snapshot of its values, so later edits to a food never change history.
- **Complete day:** mark a day complete. Only complete days count in averages and energy balance.

### Recipes and saved meals
- **Recipes:** ingredients weighed raw or as sold, optional finished weight and servings, values per serving and per 100 g cooked.
  - Cooking is assumed to change only water (stated; no retention factors).
  - A missing value on any ingredient makes it unknown for the recipe.
- **Saved meals:** log their foods separately in one tap.
- **Management:** edit, duplicate, delete.

### Targets, trends and energy balance
- **Targets:** optional calorie, protein, carbohydrate, fat and fibre targets. None are assumed.
- **Day view:** a calories ring and macro bars. Fibre, sugars, saturated fat and salt are shown with partial-coverage counts.
- **Trends (`/nutrition/trends`):** 7D–All ranges.
  - Calorie chart: complete, partial and unlogged days are distinct, with Fitbit's expenditure estimate on the same kcal axis and the target line.
  - Protein; macro distribution; target adherence.
  - Estimated energy balance (`energy-balance@2`: complete days only, ≥ 4 days).
  - The weight trend and observed rate with the phase in its own chart, plus a daily table.
- **Body & energy:** now uses your logged intake. Wearable expenditure is labelled as an estimate everywhere.

### Hydration and integration
- **Water:** target, quick-add amounts, custom amount, entries removable.
- **Today:** optional Nutrition card (Add food with the meal chosen from the time of day, Scan, Diary) and Water card.
- **Calendar:** new Food view.
- **Reports:** a nutrition section in weekly and monthly reports.

### Data, security and tests
- **Migration `0005_nutrition`:** eight new tables, nothing existing changed. All new personal data is in backup / restore, export and delete-all (integration-tested).
- **Tests:**
  - 33 new unit and integration tests, including mocked OFF responses, outages, rate limits, invalid data, duplicates, history unchanged after edits, and migration from 0.7.1;
  - E2E + axe for the diary, lookup, the not-found → create flow, editing, quick add, water, complete day, trends, library, recipes, calendar and reports;
  - unauthenticated API checks.
- **Accessibility:** badge text and danger buttons were darkened to meet contrast. Macro colours were validated for colour-vision deficiency.

## 0.7.1 — 2026-11-28 (Body weight tracker)
Weight tracking expanded in place (same storage, same smoothing); nutrition and food logging are not part of this release.
- **Quick morning log** (Today card, optional via Customise Today; also on the Weight page): prefilled with the last day's weight, ± 0.1 kg steppers or typing, today by default, yesterday or any earlier day in one tap, optional note, one-tap save. Shows whether today is logged; saving the same day again corrects it instead of duplicating, and a value that matches a scale reading already synced from Google designates that reading.
- **Weight dashboard (`/weight`, from Today, Health and Body):** trend weight (estimate) and latest weigh-in, 7-day average, previous week, week-over-week change in kg and %, 30-day trend change, starting weight and total change, lowest / highest in the range, goal progress, weigh-in consistency and streak. Ranges 7D, 30D, 90D, 6M, 1Y, All. Chart with measured daily weights (dots) and the trend (line) as clearly different marks, goal line and phase starts; tap, drag or use the arrow keys to inspect a day's weigh-ins and notes.
- **Phases:** cutting, maintaining or bulking with name, start date, starting weight, optional end date, goal and target weekly rate. Current phase shows total change, observed weekly rate (least-squares over the phase) vs your target, goal progress and a projection only when moving toward the goal. Past phases stay listed. Nothing is prescribed.
- **History (`/weight/history`):** every weigh-in by day, Manual vs Google badges, notes; edit or delete manual entries; choose which weigh-in is the day's weight (Google entries are kept). **Calendar:** new Weight view.
- **Calculation change `weight-trend@2`:** the daily weight is one weigh-in (designated, else the first between 03:00 and 12:00, else the first of the day) instead of the mean of all weigh-ins, so evening readings no longer distort single days. Identical to @1 when there is one weigh-in per day (regression test). Weekly comparisons use equal adjacent 7-day periods with ≥ 3 weigh-ins each. See [CALCULATIONS § WEIGHT](CALCULATIONS.md).
- **Data:** migration `0004_weight_tracking` adds two tables (`weight_day_choice`, `weight_phases`); notes live in the manual entry's `attrs`. Included in backup/restore, export and delete-all (integration-tested). The Body page is now "Body & energy" and links to the Weight dashboard; its old weigh-in list moved to History.
- **Fix:** bottom sheets are rendered at page level, so a sheet opened from inside a glass card is no longer positioned and clipped by that card.
- **Tests:** 22 new unit and integration tests (including the upgrade from a 0.7.0 database); E2E + axe for logging, the dashboard, phase editing, history editing and the weight calendar.

## 0.7.0 — 2026-11-28 (Advanced health insights)
New views that extend Health and Training; existing pages, data and security controls are unchanged. All new calculations are pure functions in `src/lib/metrics` (portable to the iOS app) and documented in [CALCULATIONS](CALCULATIONS.md).
- **Health monitor (`/monitor`, from Health):** resting HR, HRV, sleeping HR, breathing rate, blood oxygen, skin temperature and six more measurements. For each one: latest value, personal normal range (28 days before, mean ± 1 SD; HRV on a log scale), deviation in units and SD, a 90-day trend with the range band, data completeness, calibration status, source and methodology. Descriptive only: no diagnoses, risk scores or red/green judgements (`personal-range@1`).
- **Health calendar (`/calendar`, from Health and Today):** month grid shaded by recovery, sleep score, load or steps, with workout and journal markers. Missing days are hollow, real zeros are filled. Tap a day for its summary (recovery, readiness, sleep, load, steps, workouts with categories, rest day, plan status, goals met, journal) and links to the full day and its timeline (`calendar@1`).
- **Daily timeline (`/timeline`, from Today, Health and the calendar):** heart rate, %HRmax zones, sleep stages, workouts, Google intensity and steps on one synchronised 24-hour axis. Correct on 23 h and 25 h DST days. Drag, use the arrow keys or jump to last night or a workout to inspect any interval. Raw samples stay in the database; the page gets one-minute summaries and never draws across gaps (`timeline@1`).
- **Training planner (`/training/plan`, from Training):** weekly split with your own day names and categories, rest days, per-day adjustments, planned vs completed for this week and next, 12 weeks of adherence, consistent weeks, and comparisons between similar workouts. Uses Google sessions and your workout labels; no Hevy Pro and no recommendations (`training-plan@1`). Stored in settings; no database migration.
- **Metric pages:** the HRV and deep-sleep HRV range bands now use the same log-scale range as the monitor.
- **Tests:** 24 new unit tests (ranges, DST ticks, bucketing without interpolation, interval allocation, plan matching and history, calendar grid); E2E + axe for the four new pages on iPhone (dark/light) and desktop, including timeline selection and a plan adjustment.

## 0.6.0 — 2026-11-27 (Advanced analytics and personalisation · first release on `main`)
### Security audit and release hardening
Full audit before the first release: [RELEASE_AUDIT](RELEASE_AUDIT.md). No credential or health data was found in the Git history, tags, Actions logs or artifacts.
- **Sessions can be revoked.** Logout revokes the session server-side, so a copied cookie stops working at once. Changing the app password ends every session. New cookie format (`s2.…`): **everyone signs in once after upgrading.**
- **The login brake survives restarts** (`auth-state.json` in the runtime folder) and also covers the delete-all password check. Login and logout reject cross-origin requests.
- **The tailnet gate fails closed.** Funnel is refused first. A request that shows any sign of a proxy needs a Tailscale identity even with a forged `Host: localhost`. Before, a loopback Host skipped the Funnel and allowlist checks (the password was still required).
- **Path safety resolves symlinks and Windows junctions**, so a junction into OneDrive or the repo is refused.
- **Secrets in repo-local `.env*` files stop the app from starting** (was a warning). All files Next.js loads are checked.
- **Content-Security-Policy** and `Cross-Origin-Opener-Policy` headers.
- **Correctness:** `civilDayBounds` returned a start in the previous day for zones whose DST starts at midnight (e.g. America/Santiago). Europe/Brussels was not affected; no formula changed.
- **Tests can no longer reach real data:** Vitest always runs with a throwaway `BASELINE_HOME` and `DATABASE_PATH`.
- **CI** (`.github/workflows/ci.yml`): gitleaks over the full history, a tracked-file check for databases and credentials, typecheck, tests, build, E2E + axe on fictional data, production `npm audit`. Actions pinned to commit SHAs, read-only token, no secrets, no artifacts.
- **Privacy:** machine-specific Tailscale hostname, a local group name and a real sample count removed from the docs. `.gitignore` covers credentials, keys, databases, exports, backups, logs, temp files and mobile signing files.
- Version 0.6.0 in `package.json` and the lockfile (the lockfile still had the old name and 0.1.0).
- Windows/CI install: `npm ci --ignore-scripts && npm rebuild esbuild` (no C++ build tools needed, see TESTING).

### Milestone C: weight, energy, reports (R5, R2, R7 infrastructure)
- **Weight & energy (`/body`, from Health → Body):**
  - manual weigh-ins (duplicate-safe; manual entries can be deleted, Google entries cannot) alongside Google records
  - smoothed trend (10 %/day, time-aware), 7- and 30-day change only with enough entries
  - weight goal with a projection only when justified
  - 90-day energy expenditure (estimates)
  - energy balance shown only with ≥ 7 days of intake + expenditure (no intake source yet)
- **Reports (`/reports`, from Trends):**
  - weekly and monthly; complete days only; per-day averages vs the previous period and your 28-day normal
  - workouts, sleep debt / SRI at period end, goal completion, day-by-day charts
  - no generated text
- **Associations (Journal):**
  - yes/no habits: Welch difference with 95 % CI, ≥ 8 days per group
  - amounts and scales: Spearman ρ with 95 % CI, ≥ 20 days
  - next-morning outcomes; chance-finding count stated; association ≠ cause
- `npm run check:analytics` covers goals, body, reports and associations.

### Milestone B: personalisation (R6, R8, R9)
- **Goals (`/goals`):**
  - daily: steps, active minutes, sleep, in bed by, wake-up
  - weekly: Active Zone Minutes, Zone 2, cardio sessions
  - progress rings, a 28-day / 8-week history (shape-coded: met, missed, in progress, no data) and completion rates
  - no data is never counted as missed
- **Journal (`/journal`):**
  - quick daily entry for yes/no, amount and 1–5 habits, with optimistic saving and clearing (not logged ≠ no)
  - eight suggested habits; add, rename, reorder, archive (keeps history), restore, delete
  - 4-week history grid
- **Customisable Today:**
  - reorder (drag handle or arrows), show/hide cards, pick up to 8 favourite metrics, reset
  - new Goals, Favourites and Journal cards; the layout is saved in the database
- Settings links to Goals and Journal. Exports include workout labels, habits and journal entries.
- Fixed before release: resetting the layout failed (null in settings), caught by E2E.

### Milestone A: sleep, training, cardio (R1, R3, R4)
- **Workouts:**
  - your own name, category (push / pull / legs / upper / full body / cardio / rest) and effort 1–10
  - category filter on Training
  - comparison with similar workouts, including the average of similar sessions
  - provider data untouched; exclusions unchanged
- **Sleep:**
  - recommended bedtime from sleep need, wake-up target (new setting) and usual efficiency
  - wake after sleep onset, wakings and short awakenings
  - overnight heart-rate, HRV and SpO₂ graphs
  - naps
  - comparison with the previous night and the 14-night average
  - 30-night sleep-debt history
  - a "How sleep is calculated" sheet
- **Cardio page (`/cardio`, from Training):**
  - weekly Zone 2, Active Zone Minutes (by Google zone), cardio sessions and time, load and resting heart rate
  - rings against your goals, with the WHO guideline as a reference
  - 12-week charts and comparisons that use complete weeks only
  - %HRmax vs physiological Zone 2 explained; load ratio shown with its limitations
- **Pure, platform-independent modules:** `lib/metrics/periods.ts`, `sleep-detail.ts`, `workout-labels.ts`.
- `HrChart` now also draws overnight HRV and SpO₂. `Sheet` can close itself and has an accessible trigger label.

## 0.5.0 — 2026-11-26 (Production readiness)
### Roadmap
- `docs/ROADMAP.md`: prioritised features R1–R12 (labels, reports, Zone 2, sleep depth, goals, journal, correlations, …).
### Calculation audit ([FEATURE_AUDIT](FEATURE_AUDIT.md))
- `acwr-ewma@2`: ACWR and training balance use only complete days with ≥ 10 h heart-rate coverage. Today's partial load no longer pulls the ratio down each morning.
- `recovery@2`: HRV is required. RHR + sleep alone no longer produce a "recovery" score.
- `sleep-sri@2`: noon-to-noon windows. Unrecorded following nights no longer lower SRI.
- Daily totals: today is shown as "so far" and excluded from averages, comparisons and baselines.
- Readiness: method choice documented (Kiviniemi; HRV above the band is not flagged). Code simplified.
- Docs: zone systems, Zone 2 definition, load ring, EWMA seeding, energy error range, HR recovery, dormant strength metrics.
### Deployment (iPhone via Tailscale, autostart)
- Production server under a supervisor (`scripts/server.mjs`):
  - restart on crash with backoff, health checks
  - graceful stop that waits for a running sync
  - logs in `BASELINE_HOME\logs` (14 days, size cap)
- Windows Task Scheduler task "Baseline" (`npm run service -- install | deploy | status | logs …`): starts hidden at sign-in, or at boot with admin rights.
- Tailnet-only HTTPS via Tailscale Serve (`npm run configure -- tailscale`). A tailnet identity gate refuses Funnel traffic, and an optional login allowlist restricts access to the owner.
- Secure cookies over HTTPS, sliding 30-day sessions, `no-store` on all personal responses, HSTS.
- `/api/health` (no data), loading state, PWA manifest id/scope/maskable icon, Server block in Settings.
- `npm run dev` moved to port 3001 so it can run next to the production service.
### Data protection
- Settings → Your data:
  - back up now; daily automatic backups (keep 7/14/30)
  - raw-response retention
  - full CSV export; daily-summary download
  - delete everything (password + DELETE; revokes Google; secure_delete + VACUUM; removes backups, exports and logs)
- `npm run data -- backup | list | verify | restore | export | retention | delete-all`. Restore verifies, stops the service, keeps a safety copy and restarts. Verified on real data.
- Retention after each sync: raw API responses 90 days (default), sync history 90 days, exports 7 days. Measurements are never pruned.
- `disconnectProvider` shared by Settings and delete-all.
### Added
- 9 metric pages for Google data that was stored but not shown:
  - breathing rate in deep, light and REM sleep
  - SpO₂ low end
  - light, moderate and vigorous activity minutes
  - AZM by zone
- `docs/FEATURE_AUDIT.md`: comparison with Google Health, Bevel, WHOOP, Athlytic and Apple Fitness, and the calculation audit.

## 0.4.1 — 2026-11-26 (Sync fixes)
### Fixed
- Sync state no longer forgets the backfill. Every later sync used to re-fetch the full year (8–15 min); an incremental sync now takes under a minute with about one page per stream.
- The sync high-water mark (`syncedThrough`) never moves backwards while old chunks are re-fetched.
- A lock file left by a stopped server is released immediately when its process is gone, instead of blocking syncs for 45 minutes.
- Runs cut off by a server stop are recorded as `interrupted`, not left as `running`.

## 0.4.0 — 2026-11-26 (Analytics, redesign, workouts, automatic sync)
### Added
- Analytics engine:
  - recovery index, training readiness and fatigue flags against 28-day personal baselines, with explicit calibration
  - sleep score, need, debt, Sleep Regularity Index and midpoint variability
  - Edwards TRIMP and %HRmax zones from all-day heart rate (HRmax 220 − age, matching Google's zone model, verified)
  - ACWR and training balance
  - `derived_daily` cache and a metric registry (59 measurements)
- Pages:
  - Today: recovery / sleep / load rings, readiness, flags, last night, vitals vs baseline, activity, workouts
  - Sleep: score breakdown, stages, need/debt, consistency, bed & wake chart, sleep vitals
  - Health: every measurement
  - Metric detail: ranges, scrubbable chart, baseline band, averages, min/max, previous-period comparison, source and method sheet, data table
  - Trends; Training; workout detail; Settings
- Workouts from Google exercise sessions + Fitbit HR, no Hevy Pro needed:
  - grouping of Fitbit and Hevy-via-Apple-Health duplicates
  - zones, load, HR recovery, comparisons
  - exclusions that leave provider data untouched
- Automatic sync scheduler:
  - runs while the server is up, every 30 min by default (configurable)
  - backoff after failures; cross-process lock
  - status pill and per-stream status
- Settings: sleep need, HRmax override, sync interval. Google profile age is stored on sync.
- Liquid-Glass design system v2:
  - domain tokens for dark and light
  - floating glass tab bar, view transitions, bottom sheets
  - desktop two-column layout
- `npm run check:analytics`: coverage, status and timings on real data, never values.
- Demo seed covers all streams over 60 days.
### Changed
- Hevy is optional and nothing depends on it. Its workout page moved to `/training/hevy/[id]`.
- E2E covers every page in dark, light and desktop, with axe checks.


## 0.3.0 — 2026-11-26 (Phase 1: Google data foundation verified)
### Fixed
- Google filters used camelCase type names (`heartRate.sample_time…`) → HTTP 400 for 20 of 24 streams. Filters now use snake_case; paths stay kebab-case.
- Exercise filter: the API only accepts `exercise.interval.civil_start_time`; window replacement now matches the same civil dates (no deletion of sessions just across midnight).
- Today's total energy was always "—" (basal energy is never provided for the Air); it now uses Google's `total-calories` daily rollup.
- Workout detail preferred any overlapping Google session; it now prefers the Fitbit-recorded one over Hevy's Apple Health copy.
### Added
- Streams: activity-level, floors, altitude, swim-lengths-data, height, run-vo2-max, blood-glucose, core-body-temperature (35 streams total).
- `dailyRollUp` client + streams: total-calories, calories-in-heart-rate-zone, heart-rate daily min/avg/max.
- HRV LF/HF power, respiratory-rate SD, blood-glucose and core-temperature attributes.
- `npm run probe:google` rewritten: OK_DATA / OK_EMPTY / ERROR per stream, all pages, HR resolution, double-count check, `--history`.
- `npm run verify:google`: DB vs Google daily aggregates, duplicates, overlaps, sleep integrity, timestamps (values only with `--show-values`).
- `npm run sync -- --days N`; a later larger backfill extends history backwards automatically.
- Regression tests for every stream's method/filter/normalizer (138 tests).
### Verified against real data
- All 35 streams return valid responses. HR is sampled every 3 s; stored daily HR min/avg/max equals Google's exactly. Σ reconciled steps/distance/energy per day equals Google's daily totals exactly; raw multi-source lists would double count (up to +100 %). Re-sync is idempotent.


## 0.2.0 — 2026-11-26 (Phase 1 prep)
### Changed
- Renamed to **Baseline** (package, metadata, manifest, icons, login wordmark, docs).
- All sensitive runtime data moved to `%LOCALAPPDATA%\Baseline` (config, DB, backups, exports, probe output); enforced by `assertSafeLocation`. `.env.local` is no longer used.
- Dev/prod servers bind to 127.0.0.1. Next request logging and browser-log forwarding disabled.
### Added
- `npm run configure` (hidden prompts, Google client JSON import + deletion, Windows ACL lock-down), `npm run backup`.
- Runtime-home unit tests. E2E isolated from the real config.
- Google setup guide revalidated: restricted scopes, Personal mode (plan A) vs Testing (plan B).
### Removed
- `npm run setup` and `hash-password` (they took the password as a CLI argument).


## 0.1.0 — 2026-11-26
### Added
- Research: Google Health API v4 (legacy Fitbit Web API shut down 2 Nov 2026), Hevy OpenAPI, Fitbit Air BLE HR, iOS options. Metric inventory & availability matrix.
- Next.js 16 + TypeScript + Tailwind 4 + SQLite (Drizzle) foundation.
- Google OAuth (PKCE, encrypted tokens, refresh, re-auth detection), Google Health client, 24 sync streams, normalizers.
- Hevy client, template + workout backfill, events-based incremental sync with soft deletes.
- Raw response storage, idempotent upserts, per-stream sync state, run log, retry/backoff/throttle.
- Calculations: HR window stats, HRR/provider zones, HR recovery, Banister TRIMP, EWMA load, Epley/Brzycki e1RM, volume load, muscle sets, sleep efficiency, rolling baselines.
- UI: glass design system, floating tab bar, Today, Training, Workout detail (HR timeline/zones/recovery/sets), Settings, Login; PWA manifest & icons.
- Single-user password auth, proxy route protection, CSRF origin check, security headers.
- Probe scripts for real-data structure verification; demo seeder (fictional, separate DB).
- 56 unit/integration tests, 9 Playwright E2E tests (iPhone dark/light, desktop) with axe checks.
