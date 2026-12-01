# Baseline v1.0: full standalone PWA migration

_Branch `pwa-production` (from main `be26963` = v0.9.3, plus the `pwa-feasibility` work). Started 2026-12-01._
_The Windows app stays the working fallback throughout. Main, production and the native iOS branches are not touched until release._

## 1. Repository audit (2026-12-01)

| Area | Size | Platform-specific? | Migration |
|---|---|---|---|
| `src/lib` (calculations, nutrition, time, validation, formatting) | pure | no | **shared as is** |
| `src/server` read models and commands: `queries`, `analytics/*`, `food/*`, `weight`, `journal`, `goals`, `supplements`, `settings`, `training-plan`, `views` | 62 files | no: synchronous Drizzle on SQLite | **shared as is**, run in the browser's database worker |
| Google sync: `providers/google/*`, `sync/engine` | — | `fetch` only; `sync/run.ts` uses a file lock | engine shared; browser lock and token source |
| API route handlers `src/app/api/**` | 33 | `next/server` responses, session guard | **shared as is**; the browser calls them inside the worker (guard: local device) |
| Pages `src/app/**/page.tsx` | 30 | Server Components: synchronous data + JSX | split mechanically into a **loader** (data) and a **view** (JSX), both shared |
| UI `src/ui/**` | — | none (server imports are type-only; no async components) | **shared as is** |
| Node-only plumbing | 12 files | `fs`, `path`, `os`, `zlib`, `crypto` | browser versions (below) |

**Node-only modules and their browser counterparts:**
- `db/client`: SQLite WASM on OPFS in a worker, behind a `better-sqlite3`-compatible adapter. Drizzle and every query stay as they are.
- `env`: settings stored in the database (time zone from the device, Google client ID).
- `store` (raw responses gzip + SHA-256): SHA-256 via `@noble/hashes`. The PWA keeps the hash, not the raw body: Google data can be synced again, and bodies would fill the phone.
- `crypto`, `auth-state`, `request`, `guard`, `proxy` (login, sessions, tailnet gate, token encryption): not needed. The device is the boundary, and tokens are never stored.
- `data/backup`, `export`, `delete`, `retention`: encrypted backup to Files (backup-crypto@1), JSON export, delete-all of the OPFS database.
- `sync/run` (file lock): one writer at a time is guaranteed by the single database worker plus a Web Lock across tabs.
- `server-status`, `instrumentation`, scheduler: not applicable (no background execution on iOS).

## 2. Architecture

```
            shared                         Windows adapter                 Browser adapter (PWA)
 ┌──────────────────────────┐     ┌──────────────────────────┐   ┌────────────────────────────────────┐
 │ src/lib   calculations    │     │ Next.js server            │   │ main thread: React SPA             │
 │ src/server read models,   │◄────┤  page.tsx = loader + view │   │  router + next/link, navigation    │
 │   commands, sync engine   │     │  API routes over HTTP     │   │  stand-ins; views from src/        │
 │ src/app/api route handlers│     │  better-sqlite3 (file)    │   │        │ postMessage (RPC)         │
 │ src/loaders  page data    │     │  OAuth code flow + tokens │   │ worker: the same loaders, routes,  │
 │ src/views    page JSX     │     └──────────────────────────┘   │  sync engine on SQLite WASM + OPFS │
 │ src/ui       components   │                                    │  GIS token in memory; SW shell     │
 └──────────────────────────┘                                    └────────────────────────────────────┘
```

**Rules:**
- No feature is implemented twice. Platform differences live in the adapter modules only, swapped at build time.
- The database is opened by exactly one worker. Writes are serialised by the worker's message queue. A second tab gets a clear "Baseline is open elsewhere" screen, never a second or empty database.
- If the database cannot be opened, the app shows recovery options (retry, export what is readable, restore a backup). It never silently creates a new database.

## 3. Feature parity checklist

Status:
- **shared** = the same code runs on both platforms
- **adapter** = platform-specific part
- **limit** = browser limitation (documented)
- ✅ verified · ⏳ to verify on the iPhone

| Area | Features | Code | Status |
|---|---|---|---|
| Today | recovery/sleep/strain, readiness, weight, nutrition card, routine of the day, supplements, water, planned training, journal, layout | `/` | shared |
| Health | recovery details, sleep analysis, stages, vitals, debt, consistency, bedtime, monitor, baselines, metric detail, timeline | `/health`, `/sleep`, `/monitor`, `/metric/[id]`, `/timeline`, `/body` | shared |
| Training | history, detail, labels, effort, planner, cardio, zones, zone 2, load, comparisons; Hevy workouts | `/training`, `/training/[id]`, `/training/hevy/[id]`, `/training/plan`, `/cardio` | shared; Hevy key storage = adapter (§5) |
| Nutrition | diary, targets, barcode, OFF, generic foods, search, favourites, library, custom foods, corrections, meals, recipes, routines, weekdays, supplements, water, trends, complete day, energy | `/nutrition/**` | shared; camera = adapter (reused) |
| Progress | weight, trend, phases, goals, history, calendar, trends, reports, goals, journal/habits, body/energy | `/progress`, `/weight`, `/weight/history`, `/calendar`, `/trends`, `/reports`, `/goals`, `/journal` | shared |
| Settings | Google connection, sync, updates, storage, backup/restore, export, delete-all, appearance, privacy | `/settings` | shared view; connection, backup and updates = adapter |
| Sync | 35 Google streams, backfill, incremental, reconciliation, retries, checkpoints | `sync/engine` | shared engine; token = GIS (adapter); runs only while the app is open (limit) |
| Login | password login, sessions | `/login` | not needed on the phone (the device passcode protects it) |

## 4. Milestones and status

### Progress (2026-12-01)

**Done (milestone A):**
- **No page rewrites needed.** Baseline's own pages, API route handlers and server modules run unchanged in the browser's database worker:
  - a `better-sqlite3`-compatible adapter on SQLite WASM + OPFS;
  - a minimal server-component renderer;
  - browser versions of the Node-only modules.
- **Parity gate:** `npm run test:pwa-parity` runs the existing integration tests against SQLite WASM. 407 pass; 6 Windows-only file tests are skipped.
- **App shell:** the same layout and tab bar, a router with a base path, and `/api` calls answered by the worker.
- **Pages:** all 24 main pages render on fictional data (`pwa/dev-check.ts`), including a phone Settings page:
  - Google sign-in from a tap;
  - updates;
  - storage;
  - encrypted backup and restore;
  - CSV export;
  - delete-all.
- **Sync:** the shared engine with an in-memory Google token. The Sync pill distinguishes offline, connect, reconnect, syncing, failed, partial, interrupted and last sync.

**Next:**
- an end-to-end suite (`pwa/app.playwright.config.ts`): Windows data via Settings, logging, offline, updates, backups, mocked sync;
- automatic sync while the app is open;
- product images from the database;
- the origin decision (§5);
- deployment.

### Verification matrix

| Level | What | Status |
|---|---|---|
| Automated (Node) | Windows suite 423/423; parity on SQLite WASM 407 + 6 skipped | ✅ |
| Desktop browser (Chromium) | dev check: 24 pages on fictional data | ✅; E2E suite in progress |
| WebKit (Playwright, Windows) | not representative: OPFS fails there with a "transient" error | ✗ not usable as evidence |
| Physical iPhone | feasibility builds only (see PWA_DEVICE_CHECKLIST) | ⏳ full app pending |
| Real data | none yet (blocked on origin isolation, §5) | ⏳ |


- **A. Shared architecture:**
  - worker engine (`better-sqlite3` adapter, platform modules);
  - route dispatch;
  - SPA shell with router;
  - the first pages (Today, Weight, Nutrition);
  - the Windows app unchanged (its full test suite runs on every step).
- **B. Local-first:** all local pages, offline shell for every route.
- **C. Health and training:** the browser sync engine (bounded batches, checkpoints, resume), all health and training pages.
- **D. Migration and security:**
  - Windows export of everything listed in §6;
  - import;
  - backups;
  - origin isolation (§5);
  - updates;
  - a protected deployment.
- **E. Parity:**
  - Windows vs PWA output compared on the same fictional database;
  - performance;
  - a mobile UI review.
- **F. Release candidate:** deployed to a test path; installation, Google, migration and acceptance instructions.
- **G. v1.0.0:** only after your iPhone acceptance tests.

## 5. Decisions that need you

| What | Why | When |
|---|---|---|
| **A separate origin for real data**: create a free GitHub organisation (for example `baseline-<something>`), so the app lives at `https://<org>.github.io/` | Storage is per origin. Every Pages site of your account shares `timoplts.github.io`, and paths are not a security boundary | Before importing real data (Milestone D). I then set up the repository, Pages and the protected deployment in it |
| Approving deployments | The deployment environment requires your approval (free for public repositories) | Each release |
| iPhone acceptance tests, real Google sync, Files backup/restore, Windows export | Only you can do these | Milestones F–G |
| Hevy API key on the phone | It would be stored in browser storage (not the Keychain) | When Training is migrated; optional |

## 6. Windows → iPhone data (to be completed in Milestone D)

**Included:**
- weigh-ins (manual), phases, goals;
- personal foods, corrections, barcodes, food diary, recipes, saved meals;
- routines and weekdays, supplements and their records;
- water, journal entries, habits;
- workout labels and exclusions, training plan;
- settings: targets, appearance, Today layout, nutrition preferences;
- cached Open Food Facts products.

**Optional (`--full`):** synced Google measurements. Otherwise they are synced again on the phone.

**Never included:** OAuth tokens, client secrets, the app password hash, session secrets, the encryption key, raw provider responses.
