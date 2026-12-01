# Architecture

Single-user, local-first web app (installable PWA) with a server that owns credentials, sync and storage.

```
 iPhone (Safari, Home-Screen app)          Server (Node 22, Next.js 16 — your PC or a host)
 ┌──────────────────────────┐   HTTPS     ┌────────────────────────────────────────────────────────┐
 │ React UI (src/app, src/ui)│◀──────────▶│ proxy.ts: session check on every route                 │
 └──────────────────────────┘  cookie     │ Route handlers (src/app/api): login, OAuth, sync, conn │
                                          │ Read models (src/server/queries.ts) ─▶ src/lib/metrics  │
                                          │ Sync engine (src/server/sync) ─┬─▶ Google Health client │──▶ health.googleapis.com/v4
                                          │                                └─▶ Hevy client          │──▶ api.hevyapp.com
                                          │ Store (src/server/store.ts) ─▶ SQLite (data/health.db)  │
                                          └────────────────────────────────────────────────────────┘
```

## Layers (and where they live)
| Concern | Location | Notes |
|---|---|---|
| UI | `src/app/**/page.tsx`, `src/ui/*` (navigation and hierarchy: [UX_ARCHITECTURE](UX_ARCHITECTURE.md)) | Server Components render read models; client components only for interaction (tab bar, charts, forms). |
| Auth (app) | `src/proxy.ts`, `src/server/session.ts`, `guard.ts`, `/api/auth/login` | scrypt password hash in env; HMAC-signed cookie; same-origin check on mutations. |
| Provider auth | `src/server/providers/google/oauth.ts`, `connections.ts` | OAuth code + PKCE; tokens AES-256-GCM encrypted in DB; auto refresh; `invalid_grant` → `reauth_required`. |
| Provider clients | `src/server/providers/{google,hevy}/client.ts` | thin, typed, throttled, retrying (`http.ts`). |
| Normalization | `src/server/providers/google/normalize.ts`, `store.ts` (Hevy) | pure functions → provider-neutral rows, unit-normalized. |
| Raw storage | `raw_pages` table | every response body verbatim (gzip) + request key; allows re-normalization. |
| Normalized storage | `heart_rate_samples`, `observations`, `daily_metrics`, `sleep_*`, `exercise_sessions`, `hevy_*` | see DATA_MODEL.md |
| Sync | `src/server/sync/engine.ts`, `run.ts`, `scripts/sync.ts` | per-stream state, backfill + lookback, idempotent upserts, one run at a time. |
| Calculated metrics | `src/lib/metrics/*` | pure, versioned, tested. |
| Analytics | `src/server/analytics/*` | `series.ts` (per-day series from normalized tables), `derive.ts` (`derived_daily` cache: TRIMP, zones, worn time; rebuilt after each sync), `scores.ts` (recovery, readiness, sleep score/debt, ACWR, flags; computed on read), `registry.ts` (every metric: source, unit, explanation, method), `values.ts` (metric detail), `workouts.ts` (Google sessions → workouts). |
| Page read models | `src/server/views.ts` | one function per page, plain data to Server Components. |
| Data access port (0.9.2 PoC) | `src/lib/port.ts` (interface), `src/server/port.ts` (server adapter), `src/ui/port.tsx` (client commands + provider), `src/screens/*` (pure screens) | Async, per-feature interface for the future iPhone app. Only weight history and the morning weigh-in use it so far; see [NATIVE_MIGRATION §2a](NATIVE_MIGRATION.md). |
| Scheduler | `src/instrumentation.ts` → `src/server/sync/scheduler.ts` | in-process timer (Settings interval, default 30 min), backoff on failure, cross-process lock file in BASELINE_HOME. |
| Nutrition (0.8.0) | `src/lib/nutrition/*` (pure: barcodes, OFF normalisation, nutrients, diary, recipes, energy balance), `src/server/food/*` (library, lookup order, cache, image proxy, OFF client, demo provider), `src/server/analytics/nutrition.ts`, `/api/food/*`, `src/ui/food/*` (scanner, logger, forms) | See [ADR-0006](adr/0006-food-data.md). Lookup: library → cache → Open Food Facts → manual. Diary entries store value snapshots. |
| Settings | `settings` table, `src/server/settings.ts`, `/api/settings` | sleep need, HRmax override, auto-sync interval, Google profile age. |
| Generic foods, search, routines, supplements (0.9.3) | `src/lib/nutrition/{reference,search,routines}.ts`, `src/lib/supplements.ts` (pure, portable); `src/server/food/{search,routines}.ts`, `src/server/supplements.ts`; `/api/food/search`, `/api/food/routines`, `/api/supplements` | Generic foods are read-only JSON from ANSES-CIQUAL ([FOOD_REFERENCE](FOOD_REFERENCE.md)); everything personal (routines, supplements, records) is local SQLite and included in backup, export and delete-all. |

## Key decisions (ADRs in `docs/adr/`)
- **0001** PWA + Node server, not native, for v1: all sources are cloud APIs; HealthKit/BLE not needed.
- **0002** SQLite (better-sqlite3 + Drizzle): single user, zero ops, trivial backup (one file).
- **0003** Polling sync with lookback instead of Google webhooks: no public endpoint needed. Webhooks can be added when hosted.
- **0005** Workouts from Google exercise sessions; Hevy out of scope (Hevy's Apple Health copies carry no sets/reps/weights).
- **0006** Food data from Open Food Facts behind a provider interface, local library + cache, snapshots in the diary, browser scanner (native BarcodeDetector or ZXing) replaceable by a native plugin.
- **0004** Google `reconcile` for activity interval types, `list` (google-wearables) for vitals: prevents phone + band double counting while keeping provenance for HR.

## Sync algorithm (per Google stream)
1. Window = [today − BACKFILL_DAYS, tomorrow) on first run, otherwise [syncedThrough − lookbackDays, tomorrow).
2. Split into `chunkDays` windows (1 day for HR). For each: page through `list`/`reconcile`, store raw page, normalize, upsert in one transaction, advance `syncedThroughMs`.
3. Session streams (sleep, exercise) *replace* their window: records no longer returned by the provider are deleted (edits/deletions propagate).
4. Errors are recorded per stream. Other streams continue. 401/403/OAuth errors stop the run (no hammering).
5. State invariants: `syncedThroughMs` only moves forward. `backfilledFromMs` is written once, after all chunks of a stream succeed (earliest start covered). Writing it per chunk from stale state once made every sync re-fetch the full year (fixed in 0.4.1).
6. One sync at a time: in-process join plus a lock file in `BASELINE_HOME`. A lock whose process is gone, or older than 45 min, is replaced. Runs left `running` by a stopped server are marked `interrupted`.

Hevy: templates full refresh → workouts full backfill once → afterwards `/v1/workouts/events?since=cursor` (updates upsert, deletes soft-delete). Cursor = sync start − 5 min.

## Time handling
- Storage: UTC epoch ms + provider-supplied UTC offset (Google gives offsets per sample/interval).
- Civil days: Google offset where present, else `HOME_TIME_ZONE` (IANA) via `Intl`, which handles DST (23/25 h days are tested).
- Hevy timestamps are UTC with no offset; workouts are attributed to civil days via `HOME_TIME_ZONE`.
- Workout ↔ HR matching: samples with `startMs ≤ t < endMs` (stats). The chart shows −5/+10 min context. With multiple HR sources, the source with the most samples in the window wins (no merging).

## Future native client
The planned iPhone app (Capacitor, local SQLite) reuses the screens and `src/lib` and swaps the data source behind the DataPort: see [NATIVE_MIGRATION](NATIVE_MIGRATION.md). The web app does not depend on it.

## Performance
Measured on fictional stress databases up to several years: [PERFORMANCE](PERFORMANCE.md). Tools: `scripts/perf/*`; read-model output identity before/after a change: `scripts/perf/snapshot.ts`.

## Nutrition (0.8.0)
- **Outbound:** the server alone talks to Open Food Facts (`world.openfoodfacts.org` product API, `search.openfoodfacts.org` search, `images.openfoodfacts.org` images). The browser keeps `connect-src 'self'` and `img-src 'self'`.
- **Portability:** everything in `src/lib/nutrition` is free of Node and database imports, so the iOS app can run the same calculations against a local SQLite copy. `FoodProvider` (`lookup`, `search`) can be implemented on the device. The scanner's decoder (`src/ui/food/decode.ts`) is the only browser-specific piece and can be swapped for a native Capacitor plugin behind the same `onCode(code, kind)` callback.
- **Demo / tests:** `DEMO_MODE` uses a fictional provider (`server/food/demo-provider.ts`, unassigned GS1 prefix 0000000). Unit and integration tests mock HTTP. No test reaches the network.
