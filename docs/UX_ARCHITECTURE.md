# UX architecture: audit, sitemap and design decisions (v0.9.1)

_2026-11-29._ Screenshots are of fictional demo data only. "Before" is v0.9.0.

**Goal:** a calmer app. Show what matters first; move everything else one tap away; keep every feature.

## 1. Audit of v0.9.0

### Page length (393 pt iPhone; one screen ≈ 850 pt)

| Page | Length | Screens | Main problem |
|---|---|---|---|
| Health | 5 250 pt | **6.2** | a flat list of all 68 metrics after six tiles; nothing says what matters |
| Weight history | 4 770 pt | 5.6 | a long list (acceptable for a history page) |
| Trends | 4 450 pt | 5.2 | 17 full charts in a row |
| Sleep | 4 350 pt | 5.1 | ten sections of equal weight; overview and deep detail are mixed |
| Monitor | 3 830 pt | 4.5 | six full cards with charts before the summary of others |
| Training plan | 3 510 pt | 4.1 | the similar-workout tables dominate |
| Today | 3 500 pt | 4.1 | twelve cards; vitals, activity and favourites repeat Health |
| Reports | 3 240 pt | 3.8 | dense tables (fine for a report) |
| Cardio | 3 100 pt | 3.6 | |
| Settings | 2 710 pt | 3.2 | |
| Training | 2 620 pt | 3.1 | load chart and zones before the history |
| Nutrition diary | 1 960 pt | 2.3 | micronutrients, water and "More" links compete with the meals |

### Findings
1. **Too many equal-weight glass cards.** Nearly every block is a full glass container (blur, rim, specular highlight, shadow), so nothing stands out. Glass should mark the one primary surface per page, the tab bar and sheets.
2. **Duplicate statistics:**
   - Today shows resting HR and HRV in three places (warning flags, Favourites, Vitals).
   - Steps appear in Favourites, Activity and Goals.
   - Sleep time appears in the ring, Last night, Favourites and Goals.
3. **Information shown too early:**
   - Sleep stage tables, overnight HR / HRV / SpO₂ charts, score breakdown and bed-time charts are all expanded on first view.
   - Weight secondary statistics and past phases are expanded.
   - Training load charts come before the workout list.
4. **Poor grouping and confusing places:**
   - Weight, calendar, trends and reports live under **Health**, although they are about progress over time.
   - **Sleep** has its own tab while the other health topics share one.
   - Goals and Journal are reachable only from Settings and Today cards.
5. **Hard to discover:**
   - Trends and Reports (until 0.9.0) and Body & energy, which is only a section-header link.
   - Phases: only on the Weight page.
   - Habit associations: inside Journal.
6. **Nutrition diary:** micronutrients, the water log and a "More" list sit between the meals and the actions people need: add food, scan, re-log.
7. **Methodology text inline:**
   - Weight, Sleep and Training repeat explanations at the bottom.
   - The info buttons ("Method") exist on some pages but not on all of them.
8. **Today does not answer "what do I need to do today?":** today's planned training is not shown, and the journal check-in sits near the bottom.

### Taps for daily tasks (from a cold start on Today)

| Task | Before | After (target) |
|---|---|---|
| Check recovery and sleep | 0 (rings) | 0 |
| Log morning weight | 1 (Save on the card) | 1 |
| Scan a barcode | 2 (Today scan → camera) + confirm | 2 + confirm |
| Log a recent food again | 2 (Add food → +) | 2 |
| Log a saved meal | 3 (Add food → Recipes & meals → item → Add) | 3 |
| Check remaining macros | 0 (card) | 0 |
| Log water | 1 (+250) | 1 (now on the nutrition row) |
| Label a workout | 3 (Training → workout → label) | 2 (Today's training row → label) |
| See weight progression | 1 (Weight card link) or Health → Weight | 1 (Progress tab, chart on top) |

## 2. Sitemap (v0.9.1)

Five tabs, each with one clear purpose. Settings sits behind the profile / gear icon on Today.

```
Today (/)                 How am I doing, what do I do today
  overview: recovery · sleep · load rings, one-line readiness
  morning weight (quick entry)
  nutrition summary + water + Add / Scan
  today's training (plan + recorded)
  journal check-in
  (optional, off by default: last night, goals, activity, vitals, favourites, separate water card)

Health (/health)          How is my body
  Recovery & readiness → /metric/recovery
  Sleep (/sleep): overview, then details on demand
  Health monitor (/monitor): vitals vs your normal
  Key vitals (6 rows)
  Daily timeline (/timeline)
  All measurements (grouped, collapsed) → /metric/[id]

Training (/training)      What did I do, what's planned
  this period: workouts, load ratio
  plan (/training/plan) · cardio (/cardio)
  workout history → /training/[id]
  load & zones (collapsed)

Nutrition (/nutrition)    What did I eat
  diary: calories / macros, meals, Add food, Scan, Recent / Favourites
  header: Foods & recipes (/nutrition/foods) · Trends (/nutrition/trends) · Targets (sheet)
  water (compact)

Progress (/progress)      Where am I heading  (new hub)
  weight summary → /weight (log, chart, phase; history /weight/history)
  calendar (/calendar) · trends (/trends) · reports (/reports)
  goals (/goals) · journal & habits (/journal) · body & energy (/body)

Settings (/settings)      gear icon on Today
```

Every existing route stays where it is. Only the tab highlight and the back links change, so bookmarks and links keep working. Nothing is removed.

## 3. Design decisions

| Decision | Why |
|---|---|
| Sleep moves from the tab bar into Health; **Progress** takes its tab | Sleep is one health topic among several. Progress (weight, trends, calendar, reports, goals) had no home and was buried under Health |
| **Glass only for primary surfaces** (the page's hero card, tab bar, pills, sheets); other cards become plain **surfaces** (solid, hairline, no blur or highlight) | fewer competing effects; the one glass card per page now leads the eye |
| **Grouped lists** instead of separate cards for navigation rows and short facts | less decoration, faster scanning (iOS settings pattern) |
| **Progressive disclosure:** an overview first, then a `Disclosure` section ("Sleep stages", "Overnight", "More statistics", …) closed by default | keeps every statistic one tap away without making pages long |
| **Methodology behind ⓘ / "Method" buttons** | explanations stay available but stop taking space |
| **Today default** = overview, weight, nutrition with water, today's training, journal; the rest is optional | answers "how am I" and "what do I do". Saved layouts are kept, and Customise Today has **Use recommended layout** |
| Accent colours only for data identity (rings, chart marks, macro dots) and status; text stays in ink | fewer competing colours |
| No calculation changes | out of scope; all values are the same as before |

## 4. Result (after)

| Page | Before | After | How |
|---|---|---|---|
| Health | 5 250 pt | **1 080 pt** | recovery, sleep and monitor summary; 6 key vitals vs your normal; all 68 measurements behind one disclosure |
| Sleep | 4 350 pt | **1 490 pt** | score, time asleep vs need, in bed / woke / efficiency and tonight's bedtime first; stages, overnight charts, breakdown, comparison, history, bed times and vitals as titled disclosures with a one-line summary each |
| Trends | 4 450 pt | **1 440 pt** | one disclosure per group (first open), each summarising its averages; the duplicate report links were removed (they are on Progress) |
| Today | 3 500 pt | **1 420 pt** | overview with sleep time under its ring and readiness in one line (signals one tap away); one-row weight entry, or one line once logged; nutrition with water; today's training (plan + recorded); journal |
| Training | 2 620 pt | **1 980 pt** | history directly after the summary; plan and cardio as one grouped list; load and zones in a disclosure |
| Weight | 2 300 pt | **2 000 pt** | secondary statistics and past phases in disclosures; the footnote moved into Method |
| Nutrition diary | 1 960 pt | **1 710 pt** | trends and foods in the header, micronutrients collapsed, the "More" list removed |
| Progress | — | **1 070 pt** | new hub: weight summary card; calendar, trends, reports, weigh-in history; goals, journal, body & energy |

(393 pt iPhone, fictional demo data, full page including the tab-bar space.)

### What did not change
- Every route and every statistic still exists. Detail is one tap deeper, never removed.
- No calculation, migration, API, setting format or security control changed.
- Saved Today layouts are kept. **Customise Today → Recommended layout** applies the new default.

### Remaining usability limitations
- The Monitor, Training plan, Cardio, Reports and Weight history pages are detail pages and stay long by nature. Their content is already grouped.
- Disclosures do not remember being open between visits. This is deliberate, so each visit starts calm.
- These are desktop Chromium screenshots with iPhone profiles, not Safari on your device. A review on the phone is still needed.

## 5. Regression review (v0.9.2)

_2026-11-30. Fictional demo data only._ Question: did v0.9.1 make anything harder to find?

**Method.** The production builds of v0.9.0 and v0.9.1 were crawled from Today (every internal link, logged in, demo
database). A tap costs 1, plus 1 for each closed section (`<details>`) around the link. Result: the cheapest number
of taps from Today to each route.

| Route | v0.9.0 | v0.9.1 | |
|---|---|---|---|
| Health, Sleep, Training, Nutrition, Settings, Weight, Journal, Calendar, Timeline, metric detail | 1 | 1 | same |
| Progress | — | 1 | new hub |
| Training plan | 2 | 1 | easier |
| Body, Cardio, Monitor, Trends, Reports, Weight history, Foods, Nutrition trends, workout detail | 2 | 2 | same |
| Food and recipe detail | 3 | 3 | same |
| **Goals** | **1** | **2** | Today card is off by default; Progress → Goals |

Every page reached in v0.9.0 is still reached (25 routes; Hevy workout detail needs a Hevy connection in both).

**Other checks:**
- **Saved Today layouts.** A saved layout is stored in full (order, hidden cards, favourites), so a v0.9.0 layout keeps
  every card it showed, including Goals and Last night. Only owners who never customised Today get the new default.
  The Water card cannot appear twice: Nutrition shows its water row only when the Water card is hidden.
- **Back navigation.** Detail pages go back to their hub. In v0.9.0, Journal and Goals went back to Today; v0.9.1
  sent them to Progress even when opened from a Today card. **Fixed in v0.9.2:** links from Today cards carry
  `from=today` and those two pages go back to Today again (kept across day changes in the Journal). From Progress they
  still go back to Progress.
- **Weight, Nutrition diary, Health and Sleep:** same tap counts. Rendered markup is unchanged by v0.9.2 except the
  Journal and Goals links on Today.

**Accepted:** Goals is one tap further for owners on the default layout. It stays off by default (calmer Today), is
one switch away in *Customise Today*, and is listed on Progress with today's status ("2 of 3 met today").

## 6. Nutrition convenience (v0.9.3)

_2026-12-01. Fictional demo data._ Goal: on a normal day, apply your usual routine, adjust what changed, tick off
supplements. Taps counted from the Nutrition tab, typing not counted, sheet closing not counted.

| Action | v0.9.2 | v0.9.3 | How |
|---|---|---|---|
| Fill a usual day (4 meals, about 9 foods) | 1 if the day is empty **and** identical to yesterday; otherwise 4 × "Same as yesterday" or about 18 (2 per food) | **2**: Apply → Apply | routine of the weekday offered on Today and Nutrition; planned by default |
| Log a food you often eat, found by search | 3 + typing the amount (results opened at 100 g) | **2** (➕ on the result logs your usual amount) | unified search with usage |
| Log a generic food (e.g. cooked rice) | 5 + network ("Search Open Food Facts" → product → Choose amount → amount → Add), brand product only | **3** (result → amount → Add), **offline** | CIQUAL library |
| Undo an accidental add | 2–3 (close the sheet, entry → Delete) | **1** (Undo in the sheet) | undo toast for 6 s |
| Tick off one supplement | — (only the journal's yes/no, 2 taps, no per-supplement record) | **1** on Today (Supplements card) | checklist; journal habit filled automatically |
| Tick off all supplements | — | **2** (Mark all → confirm) | |
| Change an amount in the diary | 2 + typing | 2 + typing (unchanged) | tap entry → amount → Save |
| Recent food with last amount | 2 | 2 (unchanged) | ➕ in Recent / Frequent |

**Calm by design:**
- Nutrition gains one grouped list with two rows: the routine of the day (one Apply button) and Supplements (x of y taken).
- Routines and supplements have their own pages, one tap away. Today gains no new card by default: the routine is one row inside the Nutrition card (only when a routine is assigned to the weekday and not yet applied), and the Supplements card appears only when something is scheduled. Both can be turned off in *Customise Today*. Still five tabs.
- The add-food sheet keeps one list. A small label on each result says what it is (Generic, Mine, Product, Recipe, Meal, Open Food Facts), and near-duplicates are shown once.
