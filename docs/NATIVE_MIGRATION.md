# Native iPhone app: migration inventory and shared architecture

_0.8.1 · 2026-11-28 · Milestone C of the road to v1.0. Reviewed against v0.9.1 and updated with the v0.9.2 proof of concept (§2a) on 2026-11-30._ Supersedes the code-structure sections of `IOS_NATIVE_PLAN.md` on the `ios-feasibility` branch. That branch is kept unchanged as the record of the first proof of concept.

**Goal:** Baseline as a standalone app on one iPhone.
- **Runs on the phone:** local SQLite, Google Health sync from the phone, Open Food Facts lookups, native barcode scanning, and everything offline.
- **Cost and dependencies:** €0, no PC, no Tailscale, no paid Apple membership (SideStore with a free Apple ID).
- **The web app stays** as a fallback.

**Status:** planning and preparation only. Nothing here is verified on a device. The device gates are in §6; their results come from your iPhone.

## 1. Then and now

| | `ios-feasibility` POC (2026-11-26, from 0.5.x) | `main` at 0.8.1 |
|---|---|---|
| UI | none (test cards) | 25 pages, 40+ components, Liquid Glass, charts, sheets |
| Data | SQLite plugin speed and persistence test | 31 tables, 6 migrations |
| Providers | Google OAuth test (iOS client, PKCE) | Google sync (35 streams), Hevy (off), **Open Food Facts** |
| Device features | Keychain, native HTTP, BGAppRefreshTask, HealthKit entitlement test | **camera barcode scanner** (web), image proxy |
| Build | free macOS runner → unsigned IPA → SideStore **[verified build only]** | — |

**What the POC does not test yet** (added to the new feasibility build, §5):
- SQLite **encryption** and iOS Data Protection;
- Open Food Facts from the phone;
- **native barcode scanning**;
- offline reads;
- a timed foreground sync.

## 2. Target architecture

```
iPhone app (Capacitor 8, WKWebView, bundle id fixed forever so updates keep data)
├─ Screens (React, same components and design)          ← src/ui, src/screens (new; from src/app pages)
│    └─ useData(port.todayView, …)  loading / offline / error states
├─ DataPort (interface)                                  ← src/lib/port.ts (v0.9.2 PoC: weight)
│    ├─ web adapter: Next.js route handlers → server read models (today's code)
│    └─ device adapter: read models on the device, over async SQLite
├─ Core (pure TypeScript, shared)                        ← src/lib (already portable, CI-guarded)
│    metrics · nutrition · time · today-layout
├─ Read models + sync engine (async DB)                  ← src/server/analytics, sync, food, weight … (adapted)
├─ Platform services (interfaces, two implementations)
│    Storage (SQLite) · Secrets (Keychain) · Http (CapacitorHttp) · Crypto (Web Crypto) ·
│    Scanner (native plugin) · Files (export / backup) · Clock / Scheduler (app open, BGAppRefreshTask)
└─ Native plugins: @capacitor-community/sqlite (SQLCipher), secure storage (Keychain), @capacitor/browser + app
   (OAuth redirect), barcode scanner plugin, BGAppRefreshTask (small Swift file)
```

**Principles:**
- **Do not rewrite.** The web app keeps working at every step; each step lands on `main` behind green CI.
- **One source of truth for calculations:** `src/lib`. It is already free of Node, database, server and UI imports, enforced by `tests/unit/portability.test.ts`.
- **Read models become `async`** over a small `Db` interface (`all`, `get`, `run`, `transaction`).
  - On the server it wraps better-sqlite3, so nothing changes in practice.
  - On the phone it wraps the Capacitor SQLite plugin.
  - This is the one large mechanical change (§4).
- **Pages split in two:**
  - the **screen** is a pure component with data passed in, shared;
  - the **route** loads data: the server on the web, `useData()` on the phone.
- **Next.js static export** (`output: "export"`) builds the screens for the app bundle. Dynamic routes become query parameters.

## 2b. Added in v0.9.3 (portable by construction)

The new nutrition features follow the same split, so they move to the phone without redesign:
- **Pure, shared:** `src/lib/nutrition/reference.ts` + `reference/ciqual.json` (the generic food library, 151 KB, works
  offline), `search.ts` (ranking), `routines.ts` (apply rules, weekdays), `src/lib/supplements.ts` (schedule,
  adherence, habit value). All under the portability guard.
- **Server-only, to be ported to the device adapter:** `src/server/food/{search,routines}.ts`, `src/server/supplements.ts`
  (synchronous SQLite today), eight additive tables (`0006`). They touch the database only through simple queries, so the
  async `Db` interface of §2 covers them.

## 2a. Proof of concept in v0.9.2 (web only, verified)

**Review against v0.9.1.** The plan still holds. v0.9.1 only changed screens and navigation: no new tables, no new
server dependencies. Page and API counts in §3 are from 0.8.1; v0.9.1 added `/progress` (26 pages) and moved no data
access. The DataPort location changed from `src/core/port.ts` to **`src/lib/port.ts`**, so the existing portability
guard (`tests/unit/portability.test.ts`) covers it with no new rule.

**What was built (one read screen, one write):**

| Part | File | Runs on |
|---|---|---|
| Interface: `weight.history()`, `weight.logMorning()` (async, plain data) | `src/lib/port.ts` | both |
| Pure projection (rows → history), moved verbatim from the server query | `src/lib/weight-history.ts` | both |
| Server adapter over the existing synchronous functions | `src/server/port.ts` | web server |
| Client commands over the existing HTTP API, plus an optional `PortProvider` for a future device adapter | `src/ui/port.tsx` | browser / WebView |
| Pure screen, data passed in | `src/screens/WeightHistoryScreen.tsx` | both |
| Route = loader only: `<WeightHistoryScreen h={await serverPort().weight.history()} />` | `src/app/weight/history/page.tsx` | web server |

The API route (`POST /api/weight`, morning mode) and the page both call the same server adapter, so validation and
messages cannot drift. `WeightQuickLog` calls `useWeightCommands()`: today that is the HTTP adapter; in the app, a
`PortProvider` with a device adapter replaces it without touching the component.

**Verified identical:** rendered HTML of `/weight/history` (before and after a weigh-in), `/weight` and seven other
pages on the fictional demo database, byte for byte after removing build hashes; the four API responses of the
weigh-in (created, updated, future date, out of range); `tests/integration/data-port.test.ts` compares the new
projection with a verbatim copy of the v0.9.1 query on mixed fixtures.

**Decisions:**
- **The port is per feature, at read-model level** (`weight.history`), not a generic `Db`. Screens never see SQL. The
  async `Db` interface in §2 is still needed, but *inside* the device adapter, not in the screens.
- **No `Db` rewrite yet.** The server adapter wraps the synchronous functions in `async`. This costs nothing on the
  web and keeps the async boundary where the phone needs it.
- **No Capacitor dependency.** Nothing in the web build imports a native plugin; the device adapter does not exist yet.
- **Extending it:** one feature at a time (food diary, Today), each with the same identity check
  (`scripts/perf/snapshot.ts` for read models, HTML comparison for screens).

**What it does not prove:** async SQLite on a device, static export, offline behaviour. Those remain the device
gates in §6 and wait for the physical iPhone results.

## 3. Inventory

Legend:
- **R** = reuse as is;
- **A** = adapt (mechanical change, same logic);
- **N** = new or replacement for the phone;
- **W** = web only (not shipped in the app).

### 3.1 Pages (25)

| Page | Notes | Plan |
|---|---|---|
| `/` Today | server page + client cards | A: screen + `todayView` via port |
| `/sleep`, `/training`, `/training/[id]`, `/training/hevy/[id]`, `/training/plan`, `/cardio`, `/trends`, `/metric/[id]`, `/health`, `/monitor`, `/calendar`, `/timeline`, `/body`, `/goals`, `/journal`, `/reports`, `/weight`, `/weight/history` | server pages rendering read models | A: screen + port; `[id]` → `?id=` |
| `/nutrition`, `/nutrition/trends`, `/nutrition/foods`, `/nutrition/foods/[id]`, `/nutrition/recipes/[id]` | server pages + client sheets | A: as above; sheets unchanged |
| `/settings` | connections, sync, backup, delete | A: device actions (Keychain, Files export, local delete) |
| `/login` | app password | **W**. The phone uses device access (Face ID / passcode protects the phone). An optional app lock (LocalAuthentication) is a later option. |

### 3.2 UI components (40+)

| Group | Plan |
|---|---|
| `kit`, `primitives`, `icons`, `format`, `value-format`, `goal-format`, `TabBar` | R (TabBar: native safe-area insets already via `env(safe-area-inset-*)`) |
| Charts (`TrendChart`, `HrChart`, `Hypnogram`, `DayTimeline`, `WeightChart`, `IntakeChart`, `Ring`, `simple`) | R (SVG, pointer events; check performance on long ranges) |
| Sheets and controls (`controls` Sheet / DateNav / Segmented) | R (DateNav and Segmented use Next `Link` / search params → small router shim) |
| Editors and loggers (`WeightQuickLog`, `WeightEditors`, `GoalsEditor`, `Journal`, `PlanEditor`, `TodayCustomizer`, `WorkoutLabelSheet`, `food/*`) | A: their `fetch("/api/…")` calls go through the port (one `post()` helper per area already exists for food) |
| `food/BarcodeScanner`, `food/decode` | A: same `onCode(code, kind)` contract; the device uses the native scanner plugin, the web keeps BarcodeDetector / ZXing |
| `SyncButton`, `SyncStatus` | A: device sync status |

### 3.3 Calculation modules

| Module | Plan |
|---|---|
| `src/lib/metrics/*` (19), `src/lib/nutrition/*` (5), `time`, `today-layout` | **R**: portable, guarded by test |
| `src/server/analytics/*` (read models, registry, series, scores, derive) | A: async `Db`, no other change |
| `src/server/food/*`, `weight.ts`, `journal.ts`, `settings.ts`, `store.ts` | A: async `Db`. `store.ts` gzip uses `CompressionStream` on the phone, or raw pages are not kept on the phone (they are a re-processing cache only) |

### 3.4 Database (31 tables, migrations 0000–0005)

| Tables | Plan |
|---|---|
| All measurement, sleep, workout, settings, journal, weight, nutrition tables | R: same SQL schema and migrations, applied by the device adapter at app start before any read |
| `raw_pages` | phone: optional / short retention (cache only) |
| `provider_connections` | **N**: tokens move to the **Keychain**; the table keeps status only |
| `food_images` | R (small); phone may skip images |
| `derived_daily` | R (cache; important on the phone for speed) |

The SQL is standard SQLite. `json_extract` is available in the iOS SQLite / SQLCipher builds; this is verified by the feasibility build's self-test (§5).

### 3.5 API endpoints (30)

| Endpoints | Plan |
|---|---|
| `/api/food/*`, `/api/weight*`, `/api/journal/*`, `/api/training/plan`, `/api/workouts/*`, `/api/settings`, `/api/data/daily-summary` | A: each becomes a port method with the same Zod validation (schemas move next to the port) |
| `/api/auth/login`, `/api/auth/logout`, `/api/health` | W |
| `/api/auth/google/start` + `/callback` | **N**: native OAuth (Safari View Controller, PKCE, iOS client without a secret, redirect to the reversed client id) |
| `/api/sync` | A: sync runs in the app (on open, pull-to-refresh, BGAppRefreshTask) |
| `/api/data/backup`, `/export`, `/delete-all` | **N**: the export / backup file goes to the Files app (share sheet); delete-all drops the local database and Keychain items |
| `/api/connections/*` | A |
| `/api/food/image/[id]` | A: images served from the local database (blob → object URL) |

### 3.6 Background tasks

| Task | Web (today) | Phone |
|---|---|---|
| Google sync | in-process scheduler every 30 min + lock file | on app open (at most every 15 min) + pull to refresh + **BGAppRefreshTask** (best effort, iOS decides) |
| Derived cache rebuild | after sync | same, after sync |
| Retention, automatic backups | daily | weekly reminder to export; retention of raw pages |
| Supervisor / Task Scheduler / Tailscale | yes | **not needed** |

### 3.7 Providers

| Provider | Phone |
|---|---|
| Google Health (35 streams) | A: same client and normalizers. `fetch` via CapacitorHttp (no CORS). Token refresh with PKCE, no client secret. **Gate:** do restricted `googlehealth.*` scopes work with an iOS client? (§6) |
| Open Food Facts | A: same `FoodProvider` (`createOffProvider` with an injected `fetch`). The rate limiter runs on the phone, still per user / IP. The images host is fetched natively and stored |
| Hevy | unchanged (off; needs Hevy Pro) |

### 3.8 Security controls

| Control (web) | Phone equivalent |
|---|---|
| App password, session cookies, login brake | not needed on the device. iOS passcode / Face ID protects the phone; optional app lock later |
| Tailnet gate, Funnel refusal, same-origin checks, CSP headers | **not applicable** (no server, no network listener). CSP stays as a `<meta>` policy in the bundled HTML (`connect-src` limited to the providers' hosts) |
| Tokens AES-GCM in the DB with an env key | **Keychain** (`ThisDeviceOnly`, after first unlock for background sync) |
| `%LOCALAPPDATA%` ACL, OneDrive / repo path refusal | app sandbox + **iOS Data Protection** (complete until first unlock) + **SQLCipher** with a random key in the Keychain, so iCloud / Finder backups hold ciphertext only |
| No-store caching, no service worker | no web caches used for data; data lives only in SQLite |
| Secret scanning, no secrets in builds | unchanged. The iOS OAuth client id is not a secret but is injected at build time from a GitHub variable |
| Backup / export / delete-all | Files-app export, local delete-all, both tested on the device |

## 4. Order of work (Milestone E, after the device gates pass)

1. **Async `Db` interface** on the web.
   - Convert read models and writes to `async`. Tests stay green, and the web behaves the same.
   - Large but mechanical: about 60 files. Done area by area, each behind CI.
2. **DataPort plus screens:** move page JSX into `src/screens/*`, with web routes as thin loaders. Pattern proven in v0.9.2 for weight (§2a).
3. **Device adapter:** Capacitor SQLite (SQLCipher), migrations at start, the sync engine with CapacitorHttp, Keychain tokens, native OAuth.
4. **Static export inside Capacitor:** router shim for `Link` / search params, offline and loading states, safe areas.
5. **Device services:** native scanner, Files export / backup / restore, delete-all, BGAppRefreshTask.
6. **Release pipeline:** GitHub Actions IPA, a SideStore source, and an update-in-place test.

### Moving existing data from the Windows install

| Option | Personal data leaves your devices? | Plan |
|---|---|---|
| **Re-sync from Google on the phone** (365 days) | no (phone ↔ Google only) | default for measurements |
| **Export a Baseline transfer file on the PC → AirDrop / USB / Files to the phone → import** | no (local transfer only; never GitHub or a server) | for what Google does not have: weight phases, manual weigh-ins, journal, goals, labels, plan, **food library, diary, recipes, water**. Format: the existing SQLite backup (verified file) or a JSON subset, imported into the device schema with the same migrations |
| Upload anywhere (GitHub, cloud) | yes | **not allowed** |

## 5. Feasibility build v2 (Milestone D)

Branch `ios-feasibility-2` from `main`. `ios-feasibility` stays unchanged. The build adds these cards to the POC:

| Card | What it answers |
|---|---|
| SQLCipher | Is the database encrypted? Can it be reopened after a relaunch, an update and a re-sign? |
| Data Protection | The file protection class of the database file |
| SQL features | `json_extract` and window functions work in the device SQLite (used by Baseline's queries) |
| Shared core | Baseline's own `src/lib` calculations run in the WebView (bundled from `main`), and the results match the web for a fictional day |
| Open Food Facts | Native HTTP lookup of a public barcode; no personal data sent |
| Native scanner | Camera permission, EAN-13 scan, torch |
| Offline | Reads in airplane mode |
| Foreground sync timing | Time to fetch one day of one stream (after OAuth) |

## 6. Device gates (only you can pass these)

None of these is passed by a successful build.

| Gate | Pass when |
|---|---|
| G1 Install | SideStore installs the IPA with a free Apple ID; it opens |
| G2 Persistence | SQLite data survives relaunch, **update to a newer build**, and a **7-day re-sign** |
| G3 Encryption | the SQLCipher card passes; the Data Protection class is reported |
| G4 Keychain | the value survives update + re-sign |
| G5 Google OAuth | an iOS client (no secret) gets the `googlehealth.*` scopes and can refresh; or the weekly fallback is acceptable to you |
| G6 Health API | one day of heart rate fetched on the phone |
| G7 Open Food Facts | the lookup works on mobile data and Wi-Fi |
| G8 Camera | the native scanner reads a real product barcode |
| G9 Offline | data readable in airplane mode |
| G10 Background | BGAppRefreshTask ran at least once in 24 h (best effort; failure does not block v1.0) |

## 7. Limits of free signing (documented, to confirm on device)
- **Signatures and app limits:**
  - signatures last 7 days; SideStore re-signs on the phone (LocalDevVPN, Wi-Fi);
  - 3 sideloaded apps at once (SideStore counts as one);
  - 10 App IDs per 7 days.
- **Unavailable capabilities:**
  - push notifications, iCloud / CloudKit, App Groups (so no widgets sharing data), Associated Domains, Sign in with Apple;
  - background modes come from Info.plist and are requested, but iOS decides when they run;
  - the HealthKit entitlement on a free team is undocumented (POC card).
- **If a refresh is missed** the app will not open until it is re-signed. Data stays on the phone (G2).
