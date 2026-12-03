# Validation: fictional stress tests and the real-data checklist

_0.8.1, 2026-11-28._

Baseline is validated at two levels, and they are reported separately:

- **Tested** — automated, on fictional data, on every push (CI). This proves the code paths work and that missing data stays missing. It says nothing about your account.
- **Verified on real data** — done by the owner on the production PC with this checklist. Nothing in this file is marked verified until you run it. The development PC has no real data and cannot reach the production PC.

## 1. Automated validation (tested)

`tests/integration/validation.test.ts` runs **every page read model** through `allViews()` in `src/server/analytics/all-views.ts`. That is more than 100 read models: Today, Sleep, Health, every metric page, trends, training, cardio, goals, body, reports, associations, monitor, calendar, timeline, planner, weight (all ranges), weight history, nutrition (day, tomorrow, all ranges), food picker and library, and workouts with details. It runs them against:

| Database | What it checks |
|---|---|
| Empty (first start / after delete-all) | No errors. Steps, vitals, weight and intake are `null`, never 0 |
| Incomplete Fitbit data | Heart rate on 2 of 6 days with a 6 h off-wrist gap, steps on one day, a night with neither stages nor summary, one lone HRV sample. Gaps stay missing; the night's sleep time is unknown, not 0 |
| Duplicate measurements | Steps and zone minutes from the reconciled stream **and** a phone are counted once (**fixed in 0.8.1**, see below). Without a reconciled source the larger source is used, never the sum. A scale reading plus a manual entry give one daily weight (the morning rule), and an identical manual entry is refused as a duplicate. Two overlapping main sleep sessions give one night, not two added together |
| Missing nutrition values | A food without energy: the day total counts it as "1 without calories" and the day is left out of energy balance. Food planned with a version before rc.8 is never counted until you count it |
| DST | The 23 h and 25 h days in Brussels (2026-03-29, 2026-10-25) and the day after each |
| **Every historical schema** | A database created at each earlier migration (0000 … 0004, i.e. every released version), filled with heart rate, a weigh-in and a setting, then opened by the current version. Every migration is applied, `quick_check` is ok, the data is intact and every read model runs |

The existing suites (unit, integration and E2E with axe on three device profiles) keep covering each feature's behaviour; see [TESTING](TESTING.md).

### Fixed in 0.8.1: one source per day for interval streams (`interval-sum@2`)
- **The risk:**
  - Daily steps, distance, energy, floors, zone minutes and active minutes were the sum over **all** sources.
  - Sync stores only Google's reconciled stream for these (ADR-0004), so real data was not affected.
  - A second source would have been added on top: a re-import, an older version's rows, or a phone and a band.
- **The fix:** each day now uses one source — the reconciled stream if present, otherwise the source with the largest total. The daily timeline uses the same rule.
- **Regression tests:** `validation.test.ts → duplicate measurements`.

## 2. Real-data checklist (owner, production PC)

Do these in order. Each step says what "pass" looks like. Report failures as text (no values or screenshots of real data in GitHub issues).

### 2.1 Before upgrading
1. `npm run data -- backup` → then `npm run data -- verify <that backup>` must say ok.
2. Note the backup's file name. If anything below fails: `npm run data -- restore <backup>`.

### 2.2 Upgrade and automatic checks
3. Pull `main`, install (`npm ci --ignore-scripts; npm rebuild esbuild`), then `npm run service -- deploy` ([DEPLOYMENT](DEPLOYMENT.md)).
4. **`npm run check:analytics`** prints counts, statuses and timings only, never values. Pass looks like this:
   - every metric line runs;
   - "No errors.";
   - no read model listed as ERROR.
5. In its **Data quality** section, check:
   - `sqlite quick_check` is `ok`;
   - `migrations applied / shipped` are equal;
   - write down the duplicate and orphan counts. Duplicates are handled (one source is used), but non-zero numbers are worth knowing.
6. `npm run sync` finishes without stream errors.
7. **`npm run verify:google -- 3 --show-values`** compares three days with Google's own values, on your screen only. Pass: the listed differences are 0 or explained (time zones, today being partial).
8. `npm run food:coverage -- <10–20 barcodes from your kitchen>`. Record found / complete / not found counts only.

### 2.3 By hand on the iPhone or the PC browser (about 15 min)

| Area | Pass |
|---|---|
| Today | rings show or say "Calibrating n/14" (calibration is never shortened); vitals match the Google Health app for today |
| Sleep | last night's times and stages match the Google Health app |
| Health monitor | each measurement shows a latest value or "—"; ranges calibrate after 14 days |
| Calendar / Timeline | today's workouts and sleep appear on the right day; the timeline has no line across off-wrist gaps |
| Training / planner / cardio | the last workout shows once (Fitbit and Hevy copies grouped); planner statuses look right |
| Weight | log today's morning weight on Today; it shows on the Weight page; a scale reading the same morning is linked, not duplicated |
| Weight phases | the current phase's observed rate appears after 5 weigh-ins over 14 days |
| Nutrition | scan or type one product, log it, edit the amount, mark the day complete; Body & energy shows the balance only after 4 complete days |
| Custom foods / recipes | create one food from a label and one recipe; edit the food; yesterday's diary values do not change |
| Water | add 250 ml on Today; it appears in Nutrition |
| Goals / journal / reports | goals evaluate; a journal entry saves; this week's report opens |
| Backup / export / delete | `npm run data -- export` lists counts for the nutrition tables. **Do not run delete-all on real data** (tested on fictional data only, by design) |

Write the outcome into PROJECT_STATUS ("verified on real data", with the date) only for the rows that passed.

## 3. Known limits of what can be verified
- **Recovery, readiness and ACWR** need 14 HRV nights and 21 days with at least 10 h of wear. Until then they show "Calibrating", which is correct behaviour, not a failure.
- **Google values:** Baseline shows the API's values. If the Google Health app differs, `verify:google` shows whether the API returned something else.
- **Open Food Facts** accuracy can only be checked against packaging, by you.
