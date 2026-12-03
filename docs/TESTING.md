# Testing

| Command | What |
|---|---|
| `npm test` | Vitest unit + integration (Node, in-memory SQLite, mocked HTTP; fictional fixtures) |
| `npm run lint` | TypeScript strict typecheck (`tsc --noEmit`) |
| `npm run db:seed-demo && npm run test:e2e` | Playwright: iPhone 15 Pro dark + light, desktop. Login/auth, all pages, axe WCAG 2 A/AA (serious+critical fail the test), no horizontal overflow, full-page screenshots → `screenshots/` (git-ignored) |
| `npm run build` | production build |
| `npm audit --omit=dev` | production dependency audit (CI fails on high/critical) |
| `npm run probe:google` / `probe:hevy` | **real-data** structure probes (manual, need credentials; never in CI) |

## Your real data is out of reach of every test
- **Vitest** (`vitest.config.ts`) gives every run a fresh temporary `BASELINE_HOME` and `DATABASE_PATH`; tests open `:memory:` databases or their own temp folders. `tests/unit/security.test.ts` → *test isolation* fails if the runtime home is not that temp folder.
- **E2E** runs `next dev` with `DEMO_MODE=1` (fictional `data/demo.db`) and an isolated `BASELINE_HOME` in the temp folder, so it never reads your real `config.env`. Backup, export and delete-all refuse to run in demo mode, and the sync scheduler is off.
- **CI** ([ci.yml](../.github/workflows/ci.yml)) has no secrets and no runtime folder, sets `BASELINE_HOME` to a runner temp folder, uses fictional data only and uploads **no** artifacts (no screenshots, traces or databases).

## Installing dependencies (Windows and CI)
`better-sqlite3` 13 ships prebuilt N-API binaries for Windows, macOS and Linux inside the npm package, so nothing has to be compiled. Plain `npm ci` still tries `node-gyp rebuild` (the lockfile does not record the package's `gypfile: false`) and fails without Visual Studio Build Tools. Use:
```
npm ci --ignore-scripts && npm rebuild esbuild
```
esbuild is the only dependency with a real install script. Node 22 LTS is what CI uses.

## Release checks (0.6.0, repeated for every release since)
`npm run lint` · `npm test` · `npm run db:seed-demo && npm run test:e2e` · `npm run build` · gitleaks over the full history · `npm audit` · a production smoke test (`next start` with an isolated home and throwaway secrets: headers/CSP, login, CSRF, logout revocation, tailnet gate, login brake across a restart) and a browser pass over every page of the production build checking for CSP violations. Since 0.9.2 the last two are scripts: `npx tsx scripts/release/smoke.ts` and `npx tsx scripts/release/browser-pass.ts` (after `npm run build` and `npm run db:seed-demo`). Results: [RELEASE_AUDIT](RELEASE_AUDIT.md).

## Performance tools (0.9.2)
All on FICTIONAL data, in an isolated temporary home, with every outbound connection refused (`scripts/perf/block-network.cjs`). Results: [PERFORMANCE](PERFORMANCE.md).
- Stress databases: `SEED_STRESS=1 SEED_DAYS=365 SEED_HR_STEP_S=3 SEED_FILE=<path> npx tsx scripts/seed-demo.ts` (health and nutrition history, 1,500 custom foods). Write them outside the repo.
- `scripts/perf/readmodels.ts --db <db>`: every page's read model, cold and warm, SQL statements per model.
- `scripts/perf/http-bench.ts --db <db>` and `browser-bench.ts --db <db>`: production server (`npm run build` first): page and API latency, startup, memory; browser on an iPhone profile with 4× CPU throttling.
- `scripts/perf/bundle-size.ts`: client JavaScript, raw and gzip.
- `scripts/perf/snapshot.ts`: canonical output of every read model; run on the old and new code and `--compare` to prove an optimisation changes nothing.
- `scripts/perf/derive-dates-check.ts`: post-sync derive scan, previous vs current, on a stress database.
- `scripts/perf/search-bench.ts --db <db>` (0.9.3): unified food search latency for Dutch, English, French, typo and barcode queries. Run it under a heap cap and a timeout (see the file header) on a small fictional database; delete the database afterwards. Use `--only <query>` per process on laptops that throttle sustained background work (see PERFORMANCE).

**Resource limits for heavy tests (since 0.9.3, after the v0.9.2 incident):** normal testing uses the demo database (60 days) or small stress databases (≤ 1 year, heart rate every 5 min). Heavier runs get a heap cap (`--max-old-space-size`), a `timeout`, a free-disk check before seeding, and peak memory is reported; generated databases are deleted after a successful run.

`tests/unit/runtime-home.test.ts` covers the storage-safety guard (OneDrive/repo rejection, home resolution, config parsing).

## Coverage map
- `tests/unit/metrics.test.ts`: HR stats (weighting, gaps, nulls, window bounds), zones (Karvonen, bands), TRIMP closed form, EWMA gaps, e1RM ranges, volume, muscle sets, sleep efficiency, stage minutes, baselines (min days, ln transform).
- `tests/unit/google-normalize.test.ts`: parsers (durations, int64 strings, Date), every stream has a normalizer, HR/steps/weight/daily/sleep/exercise mapping, invalid-point skipping, AIP-160 filters, window chunking.
- `tests/unit/core.test.ts`: AES-GCM (tamper/wrong key), scrypt, retry/backoff/Retry-After/no-retry-4xx/network, URL redaction, throttle, civil dates & DST bounds, sync window planning, PKCE + OAuth URL.
- `tests/unit/security.test.ts`: test isolation, session tokens (tamper, legacy format, lifetime), logout and password-change revocation across a restart, persistent login brake, corrupt state fails closed, tailnet gate (forged Host, Funnel, allowlist), symlink/junction path safety, repo env secrets stop startup.
- `tests/unit/production.test.ts`: HTTPS detection, tailnet gate, same-origin check, sliding sessions.
- `tests/unit/insights.test.ts`: personal ranges (calibration, 28-day window, log scale, deviation positions, completeness), timeline (null buckets, no line across gaps, proportional interval allocation, zone bounds, 23 h / 25 h / half-hour hour ticks, per-minute zone seconds, interval summaries), training plan (split, overrides, day statuses, adherence, consistent weeks, split history, plan matching, untrusted JSON), calendar grid and heat (missing ≠ zero).
- `tests/unit/weight-tracker.test.ts`: one weigh-in per day (designated > morning > first, stale designation), regression vs weight-trend@1, rolling average and week-over-week sufficiency, extremes, consistency streak, least-squares rate with irregular spacing, phase lookup/progress/projection direction/validation, local time → UTC across DST.
- `tests/integration/weight.test.ts`: quick log create → correct in place, link to a synced scale reading, earlier days at 07:00, future/range refused, Google entries kept and read-only, designation switch and cleanup on delete, dashboard values with missing days, registry/calendar use the same daily weight, phases (auto-close, overlap refusal, edit, delete), backup/restore + export + delete-all include notes, designations and phases.
- `tests/unit/nutrition.test.ts`:
  - GTIN check digits, UPC-A/UPC-E normalisation, in-store codes;
  - nutrient sums with missing values, Atwater energy, plausibility warnings;
  - Open Food Facts normalisation of untrusted JSON (kJ-only, liquids, servings, junk, image host allow-list);
  - diary units, recipes (cooked weight, missing propagation), averages, adherence, energy balance rules;
  - settings validation, rate limiter, User-Agent.
- `tests/integration/nutrition.test.ts`:
  - lookup order (library → cache → provider), not-found cache and forced retry, provider down (stale cache or error);
  - in-store codes never sent, weight-encoded labels;
  - OFF client against mocked HTTP: 200/404/429/503/junk/network error, rate limit, query sanitising, image validation;
  - duplicate barcodes and names, offline search, local corrections vs provider record, refresh keeps corrections, reset;
  - **history unchanged after edit / refresh / delete**;
  - units, quick entries, copy, recipes and saved meals; rc.8: every entry counts, entries planned with an earlier
    version are kept and never counted silently (tests/integration/diary-simplified.test.ts);
  - energy balance only on complete days;
  - backup / export / delete-all include the nutrition tables;
  - migration 0005 on a 0.7.1 database.
- `tests/integration/validation.test.ts`: every page read model on empty, incomplete-Fitbit, duplicate-source, missing-nutrition, DST and every-past-schema databases ([VALIDATION](VALIDATION.md)).
- `tests/unit/time-boundaries.test.ts`: civil-day bounds on DST days (Brussels, New York, Lord Howe, midnight-DST Santiago); days tile without gaps over a year.
- `tests/integration/sync.test.ts`: Google backfill + pagination + raw pages + **idempotent re-run**, sleep window replacement (deletions), partial failure vs. auth abort, 401 → refresh → retry; token exchange with PKCE, `invalid_grant` → re-auth; Hevy backfill, update + delete events, replay without duplicates.

## Barcode lookups and real coverage
- **CI and E2E never contact Open Food Facts:**
  - tests use mocked HTTP;
  - demo mode uses a fictional provider (unassigned GS1 prefix 0000000; one code answers "not found", one simulates an outage).
- **Real coverage is measured separately and by hand:**
  - `npm run food:coverage -- <barcodes>` (or `-- --file list.txt`) runs live lookups at one per 6.5 s and prints found / complete / missing values.
  - Results of the 0.8.0 research: [NUTRITION_RESEARCH](NUTRITION_RESEARCH.md).

## Rules
- Fixtures are fictional and shaped after the official schemas. Never commit real responses. Probe reports are written to `%LOCALAPPDATA%\Baseline\probe-output` (outside the repo).
- A UI change is done only after looking at the screenshots (both themes, phone width).
