# Design system — Baseline

Tokens: `src/app/globals.css`. Kit: `src/ui/kit.tsx` (Page, Glass, LargeTitle, SectionHeader, Value, Row, Badge, Calibrating, Delta). Controls: `src/ui/controls.tsx` (DateNav, Segmented, Sheet, ExcludeToggle). `src/ui/primitives.tsx` remains only for the optional Hevy page. Charts: `src/ui/charts/`. Icons: `src/ui/icons.tsx` (original 24 px line set, no emoji). Brand: `src/ui/Logo.tsx`.

## Brand
**Baseline**: health measured against *your own* normal. Mark: a flat line with one gentle rise that returns to it (deviation and recovery). Wordmark in SF Pro Display semibold, −0.025em. The icon is the mark in coral on a graphite tile with a soft top light. Understated on purpose.

## Concept D (rc.5) — the current direction
Chosen by the owner from four prototypes (A analytics, B native iPhone, C fitness companion, D = B's refinement +
C's everyday usability). Sections below this one describe earlier versions where they conflict.

**Principles**
1. **Numbers first.** One focal number per card, rounded tabular figures; units small. Missing values are "—", never 0.
2. **Neutral surfaces, one action colour.** White / neutral grey (light), black / charcoal (dark). Indigo `--tint` is the
   only colour for actions, selection, links and the active tab. No tinted backgrounds, no ambient light field.
3. **Colour means a domain.** recovery teal · sleep violet · load and activity orange · heart rose · vitals cyan ·
   body steel blue · food amber · water cyan; macros rose/amber/blue. Domains were validated as a categorical set in
   both themes (dataviz validator: lightness band, chroma, CVD ΔE ≥ 11, normal ΔE ≥ 24). Food (amber) and load (orange)
   are close and are never charted side by side; food marks nutrition icons and calories only. Text stays in ink.
4. **Surface hierarchy** (not every card the same):
   - *Primary card* (`<Glass thick>` / `.glass`): the page's focal point, lifted with a ring, top highlight and shadow
     (dark: a lighter charcoal `--primary`). One per page.
   - *Secondary card / grouped list* (`<Glass>` / `.surface`): solid `--surface`, quiet.
   - *Inset fill* (`--fill`, `--fill-2`): controls and wells inside cards; small icon buttons (`.glass.glass-pill`).
   - *Liquid Glass* (`.liquid`): only what floats above content — tab bar, sheets, menus. Translucent fill,
     `backdrop-filter: blur(24px) saturate(185%)`, a top-lit edge highlight (`::before` mask) and a specular sheen;
     opaque fallback without backdrop-filter.
5. **Progressive disclosure.** Summaries first; reasons, all metrics and history one tap away.
6. **Honest charts.** Unchanged (see Charts).

**Type.** System SF Pro (Inter fallback on Windows); numbers in SF Pro Rounded. Large title 30/700; the date above it
is 15/400 sentence case on its own line (the uppercase eyebrow is retired); section headers 19/700; list rows 16/500
with 13 px secondary text; labels 12.5–13/500.

**Today.** Week strip → focal card → quick actions → the person's cards in their saved order.
- *Focal card:* with a wearable, recovery (one ring) with the readiness verdict, then sleep and load as two figures,
  signals and the day's timeline one tap away. Without a wearable, the day's nutrition (calories left, macros, Add food).
  The focal card leads whatever its place in a saved layout; the other cards keep their order.
- *Quick actions:* weight (opens the weigh-in in a sheet), water (+ the quick amount), supplements (takes the next
  planned one). Only parts that are on. Their full cards start hidden for new layouts; saved layouts are untouched.
- *Week strip* (Today and Nutrition, `src/ui/WeekStrip.tsx`, `lib/week-strip.ts`): Monday–Sunday, tap a day; arrows
  move a week. One indicator per day, explained by the legend line, which is also the menu to change it: calories or
  protein against the target (rings; dots when no target is set) or weigh-ins (dots). Stored as the `weekStrip`
  setting (in backups and the Windows migration). No data → no indicator; future days have none.

**Tab bar.** A compact Liquid Glass capsule sized to its tabs (66–70 pt each), indigo lens on the active tab.


### Rings (all, rc.12)
- Every circular indicator (score `Ring`, nutrition `ProgressRing`, week-strip day rings) is a **solid** neutral
  track with one continuous arc from 12 o'clock, clockwise, flat ends, computed with `arcPath`; complete from 99.99 %.
  No data / calibrating / zero = the neutral track alone. Never dashes, dots or a dash-offset animation.

### Nutrition rings (rc.8)
- **One calorie ring** (neutral ink; the warning colour when over target) with calories left in the centre and
  "eaten / target" underneath, beside **three macro rings** (protein rose, carbs amber, fat blue: the same identity
  colours as every nutrition chart) with grams eaten in the centre and "of N g" and "N g left / over" underneath.
- Today (`compact`) 104 / 52 px, Nutrition 124 / 60 px; the macro rings shrink on narrow phones.
- rc.10 (`src/ui/food/ProgressRing.tsx`): a **solid** neutral track with one continuous arc on top, drawn as an SVG
  arc path from 12 o'clock clockwise to exactly eaten ÷ target (`ringFraction`), flat ends so 1 % is 1 %, a full
  circle from 99.99 %. No dash pattern, no animation and no script: right on the first paint and after every change.
  (rc.9 used a dash pattern that started empty and filled through a script and a transition.)
- **No target:** only the neutral track and "No target", never a share of an assumed target. **Zero:** only the
  track (no dot). **Over:** a full ring, the excess in text (calories: the ring in the warning colour).
- Each ring is one image for screen readers with the full sentence (eaten, target, left or over, partial).

## Principles (0.x)
1. **Numbers first.** One hero number per card, large and tabular. Units are small and secondary. Missing values are “—”, never 0.
2. **Colour means something.** One accent per domain: recovery (green), sleep (indigo), load (orange), heart (coral), activity (amber), vitals (teal), body (lilac). Values and labels stay in ink; colour identifies (rings, strokes, icons). Everything else is neutral glass.
3. **Glass is a material, not a decoration.** One translucent layer over a quiet ambient light field. Nested glass is avoided.
4. **Progressive disclosure.** Today shows a summary. Tapping goes to detail (workout page today; metric pages planned).
5. **Honest charts.** No smoothing, no interpolation across gaps, data-driven scales, estimates labelled “est.”.

## Material: `.glass`
- Fill `--glass` (light 62 % white / dark 52 % graphite) + `backdrop-filter: blur(28px) saturate(170%)` refracting the fixed `.ambient` field (three low-alpha radial lights).
- **Rim:** 1 px gradient border via mask, bright at top-left and fading toward bottom-right (consistent light source).
- **Specular:** radial sheen in the top-left third (`::after`).
- Fallback without backdrop-filter: opaque `--glass-strong`.
- Radius 26 px cards, full pills for the tab bar and buttons.

## Type
System SF Pro on iOS (`-apple-system`), Inter fallback elsewhere. Large title 34/700/−0.02em, hero numbers 48/600, card titles 16–17/600, labels 13/500, captions 11–12. `tabular-nums` for all numbers.

## Colour tokens (light / dark)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--ink`, `--ink-2`, `--ink-3` | 100/70/60 % | 100/72/56 % | text hierarchy (all ≥ 4.5:1, checked with axe) |
| `--heart` | #f0503c | #ff6a55 | HR, zones (single-hue ordinal opacity ramp) |
| `--sleep-awake / rem / light / deep` | #f47230 #6aabf1 #2370cd #0e3d7e | #e76624 #84b9f3 #338ced #1757ac | sleep stages: ordinal blue ramp + orange awake |
| `--activity` | #e8930c | #ffb02e | steps/energy |
| `--recovery` | #13a679 | #3ddc97 | HRV, OK status |
| `--strength` | #1c68b4 | #5ab4ff | training, links |

Sleep-stage palette was checked with the dataviz palette validator: adjacent CVD ΔE ≥ 12 and normal-vision ΔE ≥ 15 in both modes. Stage is also encoded by row position and legend text, so colour is never the only cue.

## Components
- `PageTitle` (large title + eyebrow + trailing action), `SectionLabel`, `Glass`, `Stat`, `MetricLabel`, `Badge`.
- `TabBar`: floating glass capsule with a Motion `layoutId` pill (instant under `prefers-reduced-motion`). Safe-area aware.
- `Ring` (progress; null → empty track), `Sparkline` (breaks across missing days), `ZoneBars`, `Hypnogram` (tap/hover tooltip), `HrChart` (crosshair tooltip, zone bands, workout markers, gap breaks).
- `SyncButton` (starts background sync, polls, refreshes).

## Layout
Mobile-first column, max 560 px, 16 px gutters, bottom padding clears the floating tab bar + home indicator. `viewport-fit=cover` + `env(safe-area-inset-*)`. From `lg` (1024 px): max 980 px with two-column sections on Today, Health and Trends.

## Navigation & motion
- Floating Liquid-Glass tab bar: Today · Sleep · Training · Trends · Health. Settings sits behind the gear on Today. The active "lens" glides with a spring.
- Page transitions use React `<ViewTransition>` (`src/ui/kit.tsx → Page`): `nav-forward` / `nav-back` slide-and-fade for drill-down, `tab` cross-fade for tabs. All motion is disabled under `prefers-reduced-motion`.
- Bottom sheets (`Sheet`): scrim, spring-in, drag down **on the header** to dismiss, Escape closes, focus moves into the dialog.
  The body scrolls natively (never make the whole sheet draggable: that disables touch scrolling); the sheet fits
  above the keyboard. A form's main button goes in `SheetFooter` (sticky at the bottom of the sheet, inside sheets only).
- Content rises once on load (`.rise`). Rings draw their arc once (`.ring-arc`).

## Charts
- `TrendChart`: touch/mouse scrubbing with a live readout line. Lines break at missing days and are never drawn to 0. Bars are omitted for missing days. The personal baseline is drawn as a translucent band with a dashed mean. Targets (e.g. sleep need) are dotted lines.
- `HrChart`: real samples only. Gaps over 30 s break the line. Google's zones appear as faint bands.
- `Hypnogram`: stage encoded by row **and** colour.
- Zones: the Z1–Z5 colours form a sequential warm ramp. Adjacent steps are below the validator's normal-vision ΔE floor, so zones are **always drawn as labelled rows** and colour is never the identifier.
- Scores: `Ring`. A null value shows a dashed empty track, never a filled zero. Calibrating states show progress (`Calibrating`).

## Design review
UI work is reviewed through screenshots of the **fictional demo database only** (`npm run db:seed-demo`, DEMO_MODE). The owner's real data is never rendered into screenshots that leave the machine. E2E (`npm run test:e2e`) stores iPhone dark/light + desktop screenshots in `screenshots/` (git-ignored) and runs axe on every page.

## Avoid list (enforced in review)
Generic dashboard grids, neon/glow everywhere, random purple gradients, emoji icons, pill overload, placeholder copy, fake stats outside demo mode, decorative charts.

## Nutrition (0.8.0)
- **Domain tone `--food`:** lime green (#4f8a10 light, #8cc63f dark). It is used for rings, bars and the scan line, never for text.
- **Macro colours:**
  - protein `--protein`, carbohydrates `--carbs`, fat `--fat`;
  - validated with the dataviz palette checker (lightness band, chroma, adjacent CVD ΔE ≥ 11 in both themes);
  - amber is below 3:1 against white, so macros always carry a text label next to the colour.
- **Badges:** tone colours are mixed 62 % with `--ink` for the text, so 11 px badges meet 4.5:1 in both themes.
- **Calorie chart:**
  - one kcal axis;
  - solid bars for complete days, hatched bars for logged-but-not-complete days, no bar when nothing was logged;
  - a dotted line for the wearable's expenditure estimate and a dashed target line;
  - the weight trend has its own chart (no dual axis).

## Polish rules (0.9.0)
- **Phone widths:**
  - Check every page at **375 pt** (iPhone SE) and 430 pt. Nothing may overlap or truncate a label that carries meaning.
  - Rows that would truncate a name stack instead: name on its own line, numbers below.
- **Rings:** use `fluid` when several share a row; they scale down to the column.
- **Touch:**
  - At least 44 pt per target.
  - Small icon buttons use `.hit`, which extends the touch area by 6 px on each side without changing the look.
- **Segmented controls:** up to five options share the width. With more they scroll and keep the selection in view.
- **Charts:** about one date label per 60 pt of width (3–6 labels).
- **States:**
  - Every page has a loading skeleton (`loading.tsx`), an error state (`error.tsx`, no details shown) and a not-found state.
  - Empty states say what to do next.
- **Partial totals:** "≥ value", plus a screen-reader explanation. Never a cryptic symbol.
- **Today:** the default order follows the morning routine, and no card repeats another by default.

## Nutrition convenience (0.9.3)

| Element | Rule |
|---|---|
| **Entry points** | routines and supplements reach Nutrition as two rows of one grouped list (icon tile, title, one-line status, one action at most). No new tab, no new default card on Today |
| **Search results** | one list; each row has a neutral label badge naming its kind (Generic, Mine, Product, Recipe, Meal, Open Food Facts). The badge never uses an accent colour |
| **One-tap add** | the round ➕ at the end of a row adds the amount you use most; the row itself opens the amount picker with *Usual* / *Last* chips |
| **Undo** | after any add or apply, a status line with an Undo button for 6 s (adds) or until the sheet closes (routines) |
| **Questions, not errors** | a day that already has food, or a routine applied twice, is shown as a warn-tinted box with the choices (append, replace entries planned earlier, cancel / apply again, cancel), never as a red error |
| **Supplement checklist** | 36 pt circular tick (ok fill when taken), name, dose · time · state in text; skipped is struck through and labelled. Colour is never the only cue |
| **Adherence strip** | 28 small cells, ok = taken, warn = skipped, outlined = scheduled without a record; an `img` role with a text summary for screen readers, and a legend |
| **Reference data** | generic food values carry their source and markers ("not analysed", "traces", "< 0.5") in the detail disclosure |

## Hierarchy and surfaces (0.9.1, see UX_ARCHITECTURE.md)

| Element | Rule |
|---|---|
| **Primary card** | `<Glass thick>`: Liquid Glass (blur, rim, highlight). At most one per page, holding the page's main answer (Today overview, Sleep score, Health summary, Progress weight) |
| **Secondary card** | `<Glass>` renders `.surface`: solid, 1 px hairline ring, soft shadow, no blur or highlight |
| **Glass elsewhere** | only the tab bar, header icon pills, date and sync pills, and sheets |
| **Grouped list** | `<Glass className="list">` with `<Row>` items for navigation and short facts (Health, Progress, Training links, Today's training); preferred over separate cards |
| **Disclosure** | `<Disclosure title summary>`: a native `<details>`, closed by default, with a one-line summary that carries the key number. Used for secondary statistics, history and methodology-heavy content |
| **Page title** | Large title 34 pt bold; the optional eyebrow (date, phase) 13 pt caps; back link to the tab hub |
| **Section heading** | 20 pt bold, with a chevron only when it links. No more than four sections visible before a disclosure |
| **Numbers** | tabular figures. Hero values 44–56 pt, card values 20–28 pt, list values 15–17 pt with the unit at 11 pt in ink-3 |
| **Body text** | 15 pt; secondary text 12–13 pt ink-3; no paragraph longer than two lines on the overview screens. Explanations go behind ⓘ / Method |
| **Spacing** | 16 pt page gutter, 12 pt between cards in a group, 32 pt above section headings, 16 pt card padding (20 pt for primary) |
| **Radii** | 30 pt primary and sheets, 24 pt cards and lists, 18 pt inner tiles, pills fully rounded |
| **Colour** | domain accents identify data (rings, chart marks, row accents, macro dots) and status (ok / warn / danger with a label). Text stays in ink. Never two accent fills side by side for decoration |
| **Icons** | the in-house 24 pt line set at a 1.75–2.2 stroke; tinted icon tiles only in list rows |
| **Buttons** | primary = ink fill (one per card); secondary = fill-2; destructive = darkened danger text; at least 44 pt targets (`.hit` for small icons) |
| **Sheets** | for editing and methodology; title, close button, focus returns to the trigger |
| **States** | loading skeleton, empty (what to do next), error (no details), not found; calibration shown as "n/14" with a meter, never as 0 |
