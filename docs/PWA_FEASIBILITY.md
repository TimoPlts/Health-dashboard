# Standalone local-first PWA: feasibility report

_Branch `pwa-feasibility` (from main at v0.9.3) · 2026-12-01 · proof of concept in `pwa/`, separate from the Windows app._
_Physical-device results: [PWA_DEVICE_CHECKLIST](PWA_DEVICE_CHECKLIST.md). Native iOS branches `ios-feasibility` and
`ios-feasibility-2` are unchanged._

**Goal:** open Baseline in Safari, add it to the Home Screen, and use it with the PC switched off: free, no Apple
developer account, no sideloading or signing tools, no VPN, no personal data on any server.

## 1. Verdict so far

**Device results (your iPhone, reported 2026-12-01, pwa-poc-1):**
- **Passed:** installation, standalone mode, persistent storage (`persisted()` true), SQLite on OPFS, restarts, offline launch and logging, **Google sign-in inside the installed app**, Open Food Facts, live camera scanning, automatic backup tests.
- **Not yet testable:** the API test. Its button stayed disabled because of a UI bug, now fixed in pwa-poc-2.
- **Still open:** update persistence (pwa-poc-2), saving and restoring backups through Files, and what deletes the data (checklist D).

The most important unknown, the Google popup in a Home Screen app, **works**.

The **architecture works without any backend**. Everything a server did on Windows has a browser-only equivalent:

| Concern | Browser-only answer | Evidence |
|---|---|---|
| Google Health data | Direct HTTPS from the page; Google allows it | CORS verified on the real endpoints (§3.2) |
| Google sign-in | Google Identity Services token model (popup), no client secret | Official docs (§3.1); **iPhone popup = the critical device test** |
| Database | SQLite (official WASM build) on the Origin Private File System | Baseline's own 7 migrations run unchanged; schema identical column for column (test) |
| Offline | Service worker caches the app; data is local | Automated test: offline relaunch, offline logging |
| Food lookup and scanning | Open Food Facts allows browser requests; ZXing decoder | CORS verified; Baseline's OFF client and decoder reused unchanged |
| Backups | AES-256-GCM file, passphrase-derived key, saved to Files | Automated tests; Windows can write the same file |
| Hosting | GitHub Pages, static files only | Workflow in `.github/workflows/pwa-pages.yml` |
| Updates | New version waits; the database closes; migrations add tables | Automated test with two builds |

**Proven on the iPhone since:** the Google popup in the installed app, OPFS in iOS Safari, the camera in standalone mode, and persistent storage (see the device results above).

The full migration (§10) waits for the remaining device results.

## 2. Gates

✅ verified by automated tests in Chromium · 🔬 verified by a reproducible request · ⏳ pending your physical iPhone test · 🧑 your decision

| Gate | Status | What is proven | What remains |
|---|---|---|---|
| **G1** Static hosting and HTTPS | ✅ | Deployed 2026-12-01 (tag `pwa-poc-1`) to https://timoplts.github.io/Health-dashboard/: HTTPS enforced, correct types (`application/wasm`, manifest), **byte-identical** to the local Windows build (`build.json`), OPFS database, self-test, offline reload in Chromium against the live site, no host contacted but the site itself | — |
| **G2** Installation from Safari | ✅ device | Your iPhone, Add to Home Screen (reported 2026-12-01) | — |
| **G3** Standalone appearance | ✅ device | Card 1 Pass on your iPhone | — |
| **G4** Database persists across restarts | ✅ device | Your iPhone: SQLite on OPFS (`opfs-sahpool`, so no fallback needed), 39 tables, migrations applied, survives restarts; `persisted()` = true | — |
| **G5** Offline launch and local logging | ✅ device | Your iPhone: offline launch; offline weight, food and supplement logging | — |
| **G6** Google auth without a backend | ✅ device | Your iPhone, **installed app**: the Google popup returned a token (60 min). No backend, no secret | — |
| **G7** Real Google Health API requests | ⏳ (bug fixed) | CORS verified 🔬. On pwa-poc-1 the *Test the API* button stayed disabled after connecting: a UI bug (only card 5 re-rendered), not a Google problem. Fixed in pwa-poc-2 with a regression test (`tests/pwa/google.spec.ts`) | Card 6 on pwa-poc-2 |
| **G8** Open Food Facts and camera | ✅ device | Your iPhone: live rear-camera scan and OFF lookup of a real product | — |
| **G9** Encrypted backup and restore | ✅ device (automatic test) | Your iPhone: automatic backup tests pass | Save to Files / restore from Files (E1–E3) still to note |
| **G10** Updates preserve local data | ✅ / ⏳ | Automated test with two builds; the real pwa-poc-1 → pwa-poc-3 path replayed (§8). On the iPhone pwa-poc-2 was never offered (update-check bug, §8) | pwa-poc-3 on the iPhone (checklist H) |
| **G11** Storage security and persistence risks | 🧑 | Documented in §6 and §7 | Your judgement after reading them |
| **G12** PC can be switched off | ⏳ | Nothing in the PoC talks to the PC | Follows from G1–G10 on the device |

Automated evidence:
- `tests/pwa/poc.spec.ts`: end to end, two themes, axe accessibility, no external requests, no console errors.
- `tests/unit/pwa-db.test.ts` and `tests/unit/backup-crypto.test.ts`.
- `tests/unit/pwa-build.test.ts`: reproducible build and CSP.
- `tests/integration/iphone-export.test.ts`: Windows → iPhone migration file.

## 3. Google Health without a backend (highest priority)

### 3.1 What Google documents (official pages, read 2026-12-01)

- **No refresh tokens.** Token model ([use-token-model](https://developers.google.com/identity/oauth2/web/guides/use-token-model)): "there is no need to store per-user refresh tokens on your backend server"; "access tokens have a short lifetime". A new token comes from `requestAccessToken()` "from a user-driven event such as a button press". **Unattended background sync is not possible.** Each sync starts with a tap.
- **Popup only.** "Due to security concerns, only the dialog UX is supported." A redirect UX exists only for the code model, and that model needs a server to exchange the code with a client secret.
- **Reauthorization.** With `prompt: ''` "the user will be prompted only the first time". After consent, a new token is normally one tap and a brief popup. `select_account` switches accounts. `login_hint` skips the chooser.
- **Client.** A *Web application* OAuth client with the site as an authorized JavaScript origin: HTTPS, origin only, no path, no wildcard (`https://timoplts.github.io`). There is **no client secret** in this flow, and none is embedded anywhere.
- **Revocation.** `google.accounts.oauth2.revoke(token)` revokes all granted scopes. `hasGrantedAllScopes` checks partial consent.
- **The legacy implicit redirect flow is not a fallback we should use.** Google labels it ([javascript-implicit-flow](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow)) "considered insecure for browser-based single-page applications" and "provided only for legacy support". It also returns the token in the URL fragment, which the requirements rule out.

### 3.2 Direct API requests: CORS (verified, reproducible)

Run 2026-12-01 against the real endpoints, without credentials:

```
curl -s -D - -o /dev/null -X OPTIONS https://health.googleapis.com/v4/users/me/dataTypes/steps/dataPoints:dailyRollUp \
  -H "Origin: https://timoplts.github.io" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: authorization,content-type"
HTTP/1.1 200 OK
Access-Control-Allow-Origin: https://timoplts.github.io
Access-Control-Allow-Methods: DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT
Access-Control-Allow-Headers: authorization,content-type
```

The same applies to `users/me/identity` and `…/dataPoints` (GET). An unauthenticated GET returns
`401 UNAUTHENTICATED` **with** `Access-Control-Allow-Origin`, so the browser can read the error. Token revocation
(`oauth2.googleapis.com/revoke`) also allows the origin. **There is no CORS blocker.** What remains unproven is
whether Google Health's restricted scopes are granted to a *Web* client of your project. Your Windows app uses a
different client type, so card 6 tests this on the device.

### 3.3 The design in the proof of concept (`pwa/src/google.ts`)

- **Token:** kept in module memory only. It never goes to storage, a URL, the service-worker cache (the worker ignores every cross-origin request), a log or the screen. Closing the app forgets it.
- **Scopes:** the same four read-only scopes as Windows.
- **Library loading:** Google's library (`accounts.google.com/gsi/client`) loads only when you tap Connect.
- **Responses:** requests use `credentials: "omit"`, `no-referrer` and `no-store`. The dashboard shows status codes and counts, never values.
- **Expiry and revocation:** a 401 or an expired hour clears the token and asks for Connect. *Revoke* calls Google's revocation endpoint.
- **Proposed sync experience:** a *Sync* button. It does one tap to get a token (usually a brief popup with no consent screen), then about a minute of requests within the 300 requests/min limit, then forgets the token. This matches how often you open the app. No background sync on iOS is possible anyway.

### 3.4 If the popup fails in the installed app

Historically, popups in iOS Home Screen apps opened in a separate browser context. If Google's callback never reaches the app, card 5 shows "The sign-in window was closed" or "could not open". In that case the options are:

1. **Sync in a Safari tab:** no good. Safari and the Home Screen app have separate storage (§5), so data synced there would not reach the app.
2. **Implicit redirect flow:** rejected (§3.1).
3. **A tiny token-exchange backend:** rejected by the requirements, so it would have to be your explicit choice.
4. **Keep the Windows PC for Google sync only**, with manual entries and nutrition on the phone. A partial solution.

**This is the single most important device test.**

## 4. Browser storage comparison

| Option | Works on GitHub Pages | Notes | Verdict |
|---|---|---|---|
| **SQLite WASM + OPFS, `opfs-sahpool` VFS** (official `@sqlite.org/sqlite-wasm` 3.54.1, Apache-2.0) | **Yes**: no COOP/COEP needed (verified in the package source: it needs only OPFS sync access handles in a worker) | Real SQLite: transactions, indexes, Baseline's SQL and migrations unchanged; one connection (one window); export/import of the file built in | **Chosen** |
| SQLite WASM + `opfs` VFS | **No**: needs `Cross-Origin-Opener-Policy`/`-Embedder-Policy` headers, which Pages cannot send | Multi-connection | Not usable here |
| SQLite in memory + IndexedDB copy | Yes | Whole database rewritten after each change; fine up to tens of MB | **Automatic fallback** when OPFS is missing (shown on card 3) |
| IndexedDB with a typed wrapper | Yes | Every read model would need rewriting; no SQL, no joins | Rejected: large rewrite, no benefit |
| Third-party SQLite VFSes (wa-sqlite etc.) | Yes | Extra supply-chain risk for no gain over the official build | Not needed |

**Measured (Chromium, fictional data, `scripts/perf/pwa-restore-bench.ts`).** The source was a 1-year database (72 MB):

| Migration file | Size | Restore (incl. key derivation) | Page memory | Relaunch |
|---|---|---|---|---|
| Slim | 62 MB | 3.5 s | 131 MB | 1.9 s |
| Full | 68 MB | 3.0 s | 148 MB | 1.9 s |

The database self-test (create, 500 inserts in one transaction, read, update, delete, rollback, integrity check) runs in milliseconds. iPhone numbers come from the checklist.

**Schema portability:**
- `tests/unit/pwa-db.test.ts` compares every table and column created by the 7 migrations in WASM with the Windows database: identical.
- The PoC writes weigh-ins, diary entries, routine applications and supplement records exactly as the Windows app does (same source key, same snapshots), so moving data in either direction needs no conversion.

## 5. iPhone storage: what is documented and what is not

From WebKit ([storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/), [ITP 2020](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)):

- **Quota:** a browser app gets "up to 60% of the total disk space" per origin. A Home Screen web app "has the same origin quota and overall quota as when it is opened in a browser app".
- **Separate from Safari:** Home Screen apps "are not part of Safari and thus have their own counter of days of use". WebKit does "not expect the first-party in such a web application to have its website data deleted" by the 7-day rule.
- **Persistence:** `persist()` is granted "based on heuristics like whether the website is opened as a Home Screen Web App". Without it, origins are "best-effort". Eviction happens under storage pressure, LRU per origin; persistent origins "might be excluded".

**Assumptions (to be confirmed on the device, checklist §D):**
- Safari and the Home Screen app do **not** share a database (the separation statements point that way). Data typed in Safari will not appear in the app.
- Deleting the Home Screen icon deletes the app's data.
- *Settings → Safari → Clear History and Website Data* may also clear it.
- iOS Safari supports the OPFS calls `opfs-sahpool` needs (sync access handles with a synchronous `close`). If not, card 3 shows the IndexedDB fallback.

**Consequence:** the phone must never hold the only copy. The app keeps encrypted backups in Files (§7). Before deleting the app or clearing Safari data, make a backup.

## 6. Security assessment

| Risk | Assessment | Mitigation in the PoC / plan |
|---|---|---|
| **A malicious or compromised update** (the most serious one) | Code served from the origin can read everything stored for that origin. A browser has no code signing or review step like the App Store. | Deploys only from a `pwa-poc-*` tag, never from ordinary pushes. Actions pinned by SHA, a lockfile, secret scans of the source and of the built site. **Recommended:** a required reviewer on the `github-pages` environment (free for public repos), 2FA and a hardware key on the GitHub account, tag protection for `pwa-*`. The app could show its version and ask before updating; it already waits for your tap |
| Third-party code in the page | Only Google's sign-in library, loaded on demand. It runs with the page's rights; Google is already the source of the health data. ZXing and SQLite are bundled from the locked versions, with no CDN | Content-Security-Policy (`default-src 'none'`, scripts only from self and `accounts.google.com/gsi/client`, connections only to Google Health, Google sign-in and Open Food Facts). No analytics |
| XSS | Product names from Open Food Facts and typed text are the only untrusted input | All DOM building uses text nodes (no `innerHTML`); the CSP forbids inline script. The CSP is a `<meta>` element, because Pages cannot send headers, so `frame-ancestors` cannot be set |
| Data at rest on the phone | Protected by the iPhone's own encryption and passcode. Browser storage is **not** equivalent to the Keychain or an encrypted SQLite file, and the file protection class of WebKit storage is not documented | Keep a device passcode and Face ID. An extra app-level encryption key would have to live in the same origin, protected only by a passphrase typed at every launch: it protects against someone reading the files, not against code running in the app. Optional later: a WebAuthn passkey app lock (the PRF extension could derive a key; support on iOS to be verified) |
| Backups | Leave the phone, so must be strong on their own | AES-256-GCM; PBKDF2-SHA-256 with 600,000 iterations (OWASP 2023), random salt and IV; header authenticated; integrity digest inside the encryption; the passphrase is never stored. Web Crypto has no Argon2 |
| OAuth token | Short-lived, read-only scopes | Memory only, never persisted, logged or cached; revocable |
| Hevy API key (full migration) | Would be stored in browser storage, unlike Windows (encrypted with a key in `config.env`) | Store it only with your consent; Hevy allows browser requests (`Access-Control-Allow-Origin: *`, `api-key` allowed, verified) |
| Shared origin | `https://timoplts.github.io` is shared by **every** Pages site of this account. You have none today | Do not create other Pages sites on this account, or host Baseline from a separate free GitHub organisation (its own `<org>.github.io` origin) |

## 7. Backup and migration from Windows

- **Format** (`src/lib/backup-crypto.ts`, backup-crypto@1). The same pure Web Crypto code runs in the browser and in Node, and the file layout is documented in its header.
- **From Windows:** `npm run pwa:export-iphone` writes `%LOCALAPPDATA%\Baseline\exports\baseline-iphone-<date>.baseline-backup`, with the passphrase typed into a hidden prompt.
  - **Copy:** a consistent copy via SQLite's online backup, made while the service runs.
  - **Removed:** stored Google/Hevy tokens (useless off this PC), plus raw responses and heart-rate samples (Google data can be synced again; `--full` keeps them).
  - **Kept:** everything you entered: weigh-ins, phases, food library, diary, recipes, saved meals, routines, supplements and their records, goals, journal, workout labels, settings.
  - **Prepared for the PWA:** marked with its migrations and set to a rollback journal.
  - **Tested end to end:** `tests/integration/iphone-export.test.ts`.
- **Moving the file:** cable, AirDrop or a USB stick. Never a cloud service or GitHub.
- **Restoring:** card 9 checks the file, the passphrase and the database (integrity check, required tables) **before** replacing the current one.

## 8. Offline and updates

- **Service worker** (`pwa/src/sw.ts):** it precaches exactly this build's files: the app, the SQLite WASM and the bundled ANSES-CIQUAL generic foods, which are public data. It answers only same-origin GET requests for them. Google and Open Food Facts requests are never intercepted, so no OAuth or health response can enter a cache.
- **Offline behaviour:** works offline for logging weight, food (offline generic search with the shared `food-search@1` ranking), the routine, supplements, the weight trend (shared `weight-trend@2`), and backups. These need internet: Google sync, and Open Food Facts for products not looked up before (looked-up products are cached in the database, like on Windows).
- **Updates (since pwa-poc-3):**
  1. The browser checks `sw.js` on every launch, when the app comes back to the foreground, and on *Check for update*. `updateViaCache: "none"`, so GitHub Pages' `Cache-Control: max-age=600` never delays it.
  2. A new version downloads each of its files (3 attempts each) and writes an install report. Only when **every** file is cached does it take over. Taking over reloads nothing and does not touch the database; with a missing file it does not take over, so offline use stays intact.
  3. The page sees the takeover and offers *Restart*. Restart first lets every pending database command finish and closes the database. Otherwise the new code starts at the next launch.
  4. Migrations only add tables or columns (the same rule as Windows).
  5. The previous version's cache is kept until the next update, so a page still running the old code can load its files.
  6. Card 10 shows: page code, active worker, waiting/installing worker, the deployed version (`build.json`, not cached), the last check, the install report and `updateViaCache`.
- **Tests:**
  - `tests/pwa/poc.spec.ts`: two builds; the suite passed 3 runs in a row.
  - `scripts/pwa/update-path-check.ts`: against the real older builds.

### What went wrong with pwa-poc-1 → pwa-poc-2 (found 2026-12-01)

On the iPhone, *Check for update* said "No newer version available" although pwa-poc-2 was deployed. The deployment was correct:
- the live `sw.js` had the new version;
- all 11 files it precaches returned 200;
- the build was byte-identical to the local one.

The causes were in the page code of pwa-poc-1/-2:
1. **The check stopped too early.** `registration.update()` resolves when the new worker *starts* installing. The code checked `registration.waiting` right away, while about 2 MB was still downloading, and reported "no newer version".
2. **The banner depended on catching events in time.** It needed the `updatefound` event (fired during launch, possibly before the listener existed) or a waiting worker at a later launch. The code also never looked at a worker that was already installing.
3. **Not visible.** No diagnostics existed to tell these cases apart on the device.

While fixing this, testing showed two more Chromium behaviours that the design now avoids:
- A `skipWaiting()` at the end of an install did not take effect while the old worker was busy, so the page now also asks a fully downloaded worker to take over.
- Version questions sent to the workers as messages kept them busy and **blocked** the takeover. The diagnostics therefore read versions from Cache Storage, never by messaging a worker.

The fix works from the old page: the replayed path pwa-poc-1 (installed) → pwa-poc-2 (downloaded, never activated) → pwa-poc-3 took over without help from the old page code. After a relaunch, the database created by pwa-poc-1 had migration `p002` applied and kept every row.

## 9. Hosting

GitHub Pages (free for public repos, HTTPS, static only), project site at `https://timoplts.github.io/Health-dashboard/`.

**Deployment** goes through `.github/workflows/pwa-pages.yml`, triggered only by a `pwa-poc-*` tag. The build job (read-only permissions) runs:

1. a secret scan of the source;
2. the type check;
3. the PWA unit and integration tests;
4. the Chromium test;
5. the reproducible build, a file-type allowlist and a secret scan of the built site;
6. the upload.

A separate deploy job holds the only `pages: write` and `id-token: write` permissions.

**What the site contains:** no secrets, no repository secrets, no databases, no analytics, no real data. The OAuth client ID is typed in on the device; it is a public identifier but stays out of the repo.

## 10. Migration plan for the full application (only after the device gates)

**Reusable as is:**
- **Shared calculations:** every `src/lib/metrics/*` calculation, nutrition (`reference`, `search`, `routines`, recipes, barcode, OFF normalisation), supplements, goals, journal and weight. These are pure and already under the portability guard. The PoC already uses several of them.
- **Database:** the schema and migrations (identical in WASM).
- **Provider code:**
  - the Google and Hevy clients and normalisers (plain `fetch`);
  - the sync engine ("pure-ish, testable with injected clients"), which needs an async database adapter;
  - the OFF client (reused unchanged).
- **UI:** components (`src/ui`) and design tokens.
- **Data access seam:** `DataPort` from v0.9.2.

**Server-dependent, to be ported:**
- **Read models:** `src/server/queries.ts`, `src/server/analytics/*`, and `src/server/food/*`, `weight`, `supplements`, `journal`, `goals`. These are synchronous Drizzle over better-sqlite3 today and must run against the worker database (Drizzle has a SQLite-proxy driver, or a thin adapter over the same SQL).
- **Pages:** Next.js Server Components become client pages. Options: Next.js static export with client-side data loading, or a small Vite + React Router shell reusing the components. Decide after a spike.
- **Platform plumbing:** the scheduler, login, sessions, the Tailscale gate, the service and backup scripts. These are not needed on the phone; their roles are taken by the device passcode, the update flow and the encrypted backups.

**Cannot be done in a PWA:**
- background sync while the app is closed (iOS gives web apps no background execution);
- Google refresh tokens (each sync needs a tap);
- Keychain-backed secret storage;
- notifications without Web Push (Web Push requires a push server; not planned).

**Roadmap:**

| Step | Work | Gate |
|---|---|---|
| M0 | This PoC on your iPhone (checklist) | G2–G12 reviewed by you |
| M1 | Async `Db` adapter: worker SQLite behind the DataPort; port the read models one screen at a time, each verified against the Windows output on the same fictional database | Identical read-model output |
| M2 | Client-rendered pages reusing `src/ui`; offline shell; the design unchanged | E2E + axe in both themes |
| M3 | Google sync engine in the browser (*Sync* button), Hevy optional | Real sync on the device |
| M4 | Migration export from Windows → restore on the phone; a period running both | Your data matches on both |
| M5 | The PC can be switched off; Windows remains a fallback | Your decision |

The Windows app stays fully functional throughout. Nothing here changes `main` until you decide.

## 11. Resource limits used

All browser tests run with one worker. Heavy steps get a Node heap cap (1.5–2 GB) and a timeout. The 1-year benchmark database (72 MB) is seeded in a temporary folder under a 1.5 GB heap cap and deleted afterwards. The PWA page itself used at most 148 MB of JavaScript heap while restoring it.
