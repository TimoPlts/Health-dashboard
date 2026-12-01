# Roadmap

## Done
| Phase | Scope | Status |
|---|---|---|
| 0 Research & feasibility | API research, metric inventory, architecture, docs | ✅ 2026-11-26 |
| 1 Real-data integration | 35 Google Health streams verified on the owner's account, 365-day backfill, double-count checks | ✅ |
| 2 Analytics engine | recovery, readiness, fatigue flags, sleep score/need/debt/SRI, Edwards TRIMP, zones, ACWR, metric registry | ✅ |
| 3 Design & pages | Liquid-Glass design system, all pages, sheets, view transitions, desktop layout | ✅ |
| 4 Workouts without Hevy Pro | Google sessions + Fitbit HR, grouping, exclusions (false-detection removal), comparisons | ✅ |
| 5 Reliability | sync scheduler, backoff, cross-process lock, status UI | ✅ |
| 6 Production readiness | calculation audit ([FEATURE_AUDIT](FEATURE_AUDIT.md)), Tailscale HTTPS + tailnet gate, supervised autostart, PWA, backups/restore/export/retention/delete-all | ✅ 2026-11-26 |
| 7 Personalisation (0.6.0) | Milestones A–C: R1–R6, R8, R9 | ✅ 2026-11-27 |
| 8 Security audit & first release | Git/history/Actions audit, revocable sessions, persistent login brake, fail-closed tailnet gate, CSP, CI with secret scanning ([RELEASE_AUDIT](RELEASE_AUDIT.md)) | ✅ v0.6.0 on `main` |
| 9b Body weight tracker (0.7.1) | quick morning log, weight dashboard, phases, history, weight-trend@2 ([CHANGELOG](CHANGELOG.md)) | ✅ 2026-11-28 |
| 10 Nutrition & barcode scanning (0.8.0) | food diary, barcode scanner, Open Food Facts lookup, personal food library, recipes, saved meals, targets, nutrition trends, energy balance from logged intake, water ([NUTRITION_RESEARCH](NUTRITION_RESEARCH.md), [ADR-0006](adr/0006-food-data.md)) | ✅ 2026-11-28 |
| 9 Advanced health insights (0.7.0) | health monitor with personal ranges, monthly health calendar, 24-hour timeline, training planner ([CHANGELOG](CHANGELOG.md)) | ✅ 2026-11-28 |

## Road to v1.0: standalone iPhone app (feature freeze)
Major features are frozen; the goal is a polished, free, private app that runs on the iPhone without the PC.

| Milestone | Scope | Status |
|---|---|---|
| A · v0.8.1 Stability & validation | every read model on stress databases, duplicate-source fix, data-quality report, real-data checklist ([VALIDATION](VALIDATION.md)) | ✅ tested on fictional data · **real-data run pending** (production PC not reachable) |
| B · v0.9.0 UI & UX polish | consistency audit of every page at three iPhone sizes and both themes; morning-first Today; small-phone fixes; error / not-found states; 44 pt targets | ✅ tested (screenshots on demo data); **your review on the iPhone pending** |
| B2 · v0.9.1 Information architecture & UX | five tabs (Progress hub, Sleep under Health), calmer Today, progressive disclosure, selective glass ([UX_ARCHITECTURE](UX_ARCHITECTURE.md)) | ✅ tested on demo data · **your review on the iPhone pending** |
| C · Native architecture | migration inventory, shared-core guard, target architecture ([NATIVE_MIGRATION](NATIVE_MIGRATION.md)) | ✅ documented; code changes start in E |
| D · Free iPhone feasibility v2 | new POC build (SQLCipher, Data Protection, OFF, native scanner, offline, sync timing) on branch `ios-feasibility-2` | ✅ **IPA built for free** (Actions run #3, Xcode 26.3); **device gates G1–G10 not run: they need your iPhone** |
| E · Standalone app (`ios-native`) | async data port, screens, device adapter, native OAuth, scanner, offline logging, BG refresh, export / delete | after the gates pass |
| F · Native performance & security | startup, queries, charts, battery; OAuth, Keychain, SQLCipher, permissions, signing | after E |
| G · v1.0.0 | works on your iPhone with the PC off; update and weekly re-sign keep data | after F, on device |

## Next: prioritised features (after v1.0)
Ranked by **usefulness** for daily use, **feasibility** with data Baseline already has, and **readiness** (how much history the feature needs). Each one is built one at a time, with the usual rules: documented method, tests, missing ≠ 0, no AI.

| # | Feature | Why | Inputs / method | Size | Depends on | Earliest useful |
|---|---|---|---|---|---|---|
| **R1** ✅ | Manual workout labels + effort | Auto-detected and Hevy-imported workouts carry generic names. A label ("Push day", "Zone 2 ride") and an optional 1–10 effort make history readable. **Exclusion of false detections already exists.** | New `workout_labels` table keyed like `exercise_exclusions`, never modifying provider rows. Effort is shown next to HR load and is not mixed into it. | S | — | now |
| **R2** ✅ | Weekly & monthly report | One page per week/month: averages vs previous period and vs baseline, best/worst days, training distribution, sleep consistency. | Existing `metricDetail` aggregates; partial-week rules as for daily totals. Generated on read, no AI text. | M | ≥ 4 weeks of data for comparisons | mid-Dec 2026 |
| **R3** ✅ | Cardio & Zone 2 view | Weekly Zone 2 minutes and AZM vs the WHO 150 min/week guideline; today's load range that keeps ACWR within 0.8–1.3. | Derived zone minutes; AZM (Google); ACWR band × chronic load (Gabbett 2016). Label as %HRmax Zone 2 (CALCULATIONS limits). | M | ACWR needs 21 tracked days | load range ≈ 2026-12-15; rest now |
| **R4** ✅ | Sleep page depth | Bedtime target from sleep need + usual wake time; overnight HRV and SpO₂ curves; awakenings; naps. | HRV/SpO₂ samples (stored, night-attributed); median wake time over 14 nights. | M | — | now |
| **R5** ✅ | Weight trend | A smoothed trend so daily water swings don't read as change. | Exponentially smoothed weight (10 % per day, Walker *The Hacker's Diet*) with raw points; only with ≥ 1 entry/week. | S | weight entries (1 so far) | when weighing regularly |
| **R6** ✅ | Daily habit journal | Log caffeine, alcohol, late meal, stretching, etc. in a few taps; the basis for R7. | Owner-defined yes/no or count habits; one row per day; quick-entry sheet on Today. | M | — | now |
| **R7** 🟡 | Habit correlations | "On days after alcohol your HRV was 9 % lower." | Next-day HRV/RHR/sleep on habit vs no-habit days: difference in means with a 95 % CI and n per group. Shown only with ≥ 8 nights in each group. Wording is "associated with", never causal. | M | R6 + several weeks of logging | ≈ 4–8 weeks after R6 |
| **R8** ✅ | Personal goals | Targets for steps, AZM/week, sleep duration, bedtime window, Zone 2 per week, with progress rings. | Owner-set targets; progress from existing metrics. Never auto-generated. | S–M | — | now |
| **R9** ✅ | Customisable Today | Choose and order the cards (vitals, activity, workouts, goals, habits). | Per-user layout in `settings`; same components. | M | R8, R6 add cards worth choosing | after R6/R8 |
| **R10** ✅ | Nutrition & hydration, energy balance | Energy in vs out with weight trend context. | Built into Baseline in 0.8.0 (own diary, Open Food Facts lookups); energy balance only on days marked complete. | L | — | now |
| **R13** ✅ | Generic foods offline (raw meat, rice, vegetables) | Faster logging of unbranded foods without OFF. | Built in 0.9.3: 359 foods from ANSES-CIQUAL 2025 (Licence Ouverte 2.0, checked), read-only, Dutch names ([FOOD_REFERENCE](FOOD_REFERENCE.md)). | M | — | now |
| **R15** ✅ | Daily routines and supplements | Most days are the same: apply a saved day in one tap, adjust, tick off supplements. | Built in 0.9.3: routines (planned by default, conflict and duplicate checks, undo, weekdays), supplement checklist with adherence; unified local food search. | M | — | now |
| **R14** | Native barcode scanner | Faster, more robust scanning on iPhone. | Capacitor plugin behind the existing decoder interface (ADR-0006). | S–M | native app | with the iOS app |
| **R11** | Hevy import (optional) | Exercises, sets, weights, e1RM, volume. | Client and normalizer exist and are tested ([ADR-0005](adr/0005-workouts-from-google.md)). | S to enable | Hevy Pro (paid; owner's decision) | conditional |
| **R12** | Live Bluetooth heart rate | Live HR during a workout in Baseline. | iOS Safari has no Web Bluetooth, so this needs a native iOS app (Swift/Expo) calling Baseline's server. | L | native app | low priority |

**Recommended order:** R1 → R4 → R3 → R8 → R6 → R2 (mid-December) → R7 → R9 → R5. Done: R1, R3, R4 (Milestone A), R6, R8, R9 (Milestone B), R2, R5 (Milestone C), 2026-11-27. R7: statistics and safeguards built; results appear once enough journal days exist. R10 was built in 0.8.0. R11–R12 are conditional on a purchase or the native app.

## Infrastructure (as needed)
- Start at boot without signing in: `npm run service -- install` from an administrator terminal ([DEPLOYMENT](DEPLOYMENT.md)).
- Move the repo out of OneDrive to remove the `node_modules`/`.next` sync caveat (the development PC already keeps it on a local drive).
- Native iOS app: feasibility branch `ios-feasibility` (Capacitor, free macOS CI builds). Before it holds real data: on-device database encryption (the POC has `iosIsEncryption: false`), iOS Data Protection, Keychain for tokens, and actions pinned to commit SHAs like `ci.yml`.
- Google webhooks (instead of polling) would need a public endpoint. Not planned, because the app stays tailnet-only.

## Calibration
Recovery, readiness and HRV/RHR baselines need 14 nights; ACWR needs 21 tracked days of ≥ 10 h wear. The Fitbit Air was first worn on 2026-11-24, so these become available around **2026-12-08** and **2026-12-15**. Calibration periods are not shortened.
