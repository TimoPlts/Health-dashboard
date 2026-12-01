# Release audit: Baseline v0.6.0 (with release checks up to v0.9.1)

_2026-11-27 · first release on `main` · audited branch `phase-0-foundation` (base `866acfc`) · all findings redacted: no secret or personal value appears in this document, the logs or the conversation it was produced in._

**Verdict: release.** No credential, token, password hash, health value, database, export, probe report or personal identifier was found in the Git history, tags, GitHub Actions logs or artifacts. Nothing needs to be revoked or rotated. One fail-open bug in the tailnet gate and the five reported weaknesses were fixed or explicitly accepted (below).

## 1. Scope and method
| Area | Scope | Method | Result |
|---|---|---|---|
| Git history | all 18 commits on every ref (`main`, `phase-0-foundation`, `ios-feasibility`); 0 tags; 0 stashes | gitleaks 8.30.1 (`git --log-opts=--all`, redacted) | **0 findings** |
| Personal identifiers in history | every blob of every commit | pattern search: e-mail addresses, Windows user paths, `.ts.net` names, Tailscale 100.64/10 IPs, hostnames, Google secret/token/client formats, password-hash formats, UUIDs, sensitive file names; plus an exact-match search for the owner's real identifiers (Tailscale IPs, device and tailnet names, login, e-mail addresses, Windows user name — 43 values, kept only in a temp file that was deleted afterwards) | real identifiers: **0** in file contents. Commit **metadata** carries the owner's personal e-mail (see F-5). Tailscale-looking values in tests are fictional (`example-tailnet`, `100.64.0.x`, `@example.com`) |
| Working tree | tracked, untracked and ignored files | gitleaks `dir`; `git status --ignored` | 7 hits, all in ignored local build/tool folders (`.next/dev` Next.js dev keys, a scanner's README); never committed |
| `.gitignore` | rules vs. tracked files | `git ls-files -ci --exclude-standard` | no tracked file is ignored by the new rules |
| GitHub Actions | 2 workflow runs (`ios-feasibility`), full logs | downloaded, gitleaks + identifier search | **0 findings**; only the public repo URL and the runner's own paths |
| Actions artifacts | 2 artifacts, 4 unsigned IPAs | downloaded, unpacked, gitleaks + identifier search + file-type check | **0 findings**; no provisioning profile, database or config; embedded iOS OAuth client ID is empty; deleted locally after inspection |
| GitHub settings | repository | `gh api` | public; secret scanning **on**, push protection **on**, 0 alerts; 0 Actions secrets, 0 variables; default workflow token read-only. At audit time `main` was not branch-protected and Dependabot was off; both were enabled after the release (§3) |
| Releases | — | `gh api` | none before v0.6.0 |
| Application | auth, sessions, CSRF, gate, OAuth, crypto, routes, headers, logs, files | code review + new tests + production smoke test | see §2 |
| Dependencies | lockfile | `npm audit`, usage review | see §4 |

## 2. Findings and remediation
Severity: **High** = could expose data or bypass a control · **Medium** = weakens a control · **Low** = hardening / hygiene.

| ID | Severity | Finding | Status |
|---|---|---|---|
| F-1 | **Medium** | **Tailnet gate failed open on a forged Host.** `tailnetAllowed()` accepted any request whose `Host` was loopback *before* checking the Funnel and identity headers. A request through Tailscale Serve (or Funnel, if ever enabled) with `Host: localhost` skipped the Funnel refusal and `TAILNET_ALLOWED_LOGINS`. The app password was still required. | **Fixed.** Funnel is refused first; any sign of a proxy (identity/Funnel header, non-loopback `X-Forwarded-For`/`-Host`, which Next.js never overwrites) requires a Tailscale identity. Unit + production smoke tests. |
| F-2 | **Medium** | *(reported)* Signed sessions stayed valid after logout until expiry. | **Fixed.** Tokens carry a random id and issue time; logout revokes that id server-side; a password change revokes all sessions. Stored in `auth-state.json`; corrupt state fails closed. Old cookies are rejected (one re-login after upgrade). |
| F-3 | **Medium** | *(reported)* Login brake was in memory and reset on restart. The delete-all password check had no brake. | **Fixed.** Failures persist in `auth-state.json`; the delete-all password check shares the brake. Verified across a restart. |
| F-4 | **Medium** | *(reported)* Runtime path checks did not resolve symlinks or Windows junctions. | **Fixed.** `assertSafeLocation()` checks the written path and the real location (`realpathSync.native` of the nearest existing folder) against resolved OneDrive and repo roots. Junction test. |
| F-5 | **Low** | *(reported)* Secrets in repo-local `.env*` files only produced a warning; only 4 of the 8 files Next.js loads were checked. | **Fixed.** Startup refuses (names only, no values); all 8 files checked. |
| F-6 | **Low** | Public docs contained a machine-specific Tailscale hostname, a machine-specific local group name and one count derived from real health data. | **Fixed** in the current docs (placeholders / generic wording). The old text remains in public history (identifiers, not credentials; the hostname did not match the current tailnet). No rotation needed; optional: rename the machine before enabling HTTPS certificates. |
| F-7 | **Low** | Commit metadata of all 18 published commits contains the owner's personal e-mail. The v0.6.0 merge commit (`f486193`, created by GitHub's merge button) carries the GitHub account's e-mail, a second personal address, because *Keep my email addresses private* is off on the account. | **Mitigated.** New commits use GitHub's no-reply address; later changes reach `main` by fast-forward to the CI-verified PR commit, so GitHub creates no merge commit. Rewriting history would need a force-push, which branch protection now blocks and which was not approved (copies may already exist). Owner action: enable *Keep my email addresses private* (GitHub → Settings → Emails). |
| F-8 | **Low** | No Content-Security-Policy. | **Fixed.** CSP (`'self'` everywhere, `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), plus `Cross-Origin-Opener-Policy`. Browser pass over every production page: no violations. |
| F-9 | **Low** | Login and logout did not check the request origin (login CSRF, forced logout). | **Fixed.** Same-origin required. |
| F-10 | **Low** | Tests could in principle reach the real runtime folder (none did: all used `:memory:` or temp homes). | **Fixed.** Vitest forces a throwaway `BASELINE_HOME`/`DATABASE_PATH`; a test asserts it. |
| F-11 | **Low** | `.gitignore` did not cover credential JSON, keys/certificates, SQLite3 files, CSV exports, backups, logs, temp files, signing files. | **Fixed.** |
| F-12 | **Low** | No CI on the application; no automated secret scan. | **Fixed.** `ci.yml`: gitleaks (full history + tree), tracked sensitive-file check, typecheck, tests, build, E2E + axe on fictional data, production `npm audit`. SHA-pinned actions, read-only token, no secrets, no artifacts. |
| F-13 | **Low** (correctness) | `civilDayBounds` started the day in the previous civil day for zones whose DST begins at midnight (e.g. America/Santiago). Europe/Brussels unaffected. | **Fixed** with tests (DST days in four zones; a year of days tiles without gaps). No formula changed. |
| F-14 | Info | Version mismatch: `package.json` 0.5.0, lockfile 0.1.0 under an old project name, docs 0.6.0. | **Fixed:** 0.6.0 everywhere; no dependency changed. |

Reviewed without findings: scrypt hashing with constant-time compare; AES-256-GCM token encryption with random IV; OAuth Authorization Code + PKCE (S256), 192-bit state compared in constant time, 10-minute encrypted transaction cookie, read-only scopes, revocation on disconnect; every mutating API route requires session + same origin, every read route requires a session; Zod validation on all JSON inputs; no raw HTML rendering; parameterised queries (Drizzle) — the only interpolated SQL uses fixed table names from `sqlite_master`; `/api/health` returns no personal data; logs hold counts/statuses only, request URLs are not logged; backups, export and delete-all refuse demo mode; delete-all uses `secure_delete` + VACUUM; exports neutralise spreadsheet formulas and exclude credentials.

## 3. Accepted residual risks
See [SECURITY → Residual risks](SECURITY.md). In short: health data at rest is plain SQLite behind a user-only ACL (use BitLocker / Device Encryption; SQLCipher rejected as disproportionate); code running as the owner's Windows user is trusted; the login brake is global (a tailnet member could keep login locked, not get in); a renewed session's predecessor stays valid until its expiry unless logged out; CSP needs `'unsafe-inline'` scripts for Next.js; dev-only esbuild advisory in drizzle-kit; old public history keeps the items in F-6/F-7; the repository stays public for free macOS CI (trade-off documented in SECURITY).

**GitHub settings (applied after the release, 2026-11-27):**
- **`main` is protected:**
  - both CI checks are required (*Secret scan (gitleaks, full history)* and *Typecheck, tests, build, E2E (fictional data)*), and they must come from GitHub Actions
  - force-push and deletion are blocked
  - open review conversations must be resolved
  - the rules apply to admins too, so every change reaches `main` through a PR with green CI
  - approving reviews are not required (single maintainer)
- **Dependabot alerts and security updates are enabled.** Open alert #1 is GHSA-67mh-4wv8-2f99 (esbuild, development, transitive via drizzle-kit), the accepted advisory in §4.
- Optional, not enabled: secret scanning for non-provider patterns.

## 4. Dependency and code audit
- `npm audit`: production dependencies **0** vulnerabilities. All dependencies: 4 *moderate*, one advisory (GHSA-67mh-4wv8-2f99, esbuild ≤ 0.24.2 dev-server CORS) via drizzle-kit's bundled esbuild; not reachable (Baseline never runs esbuild's server). npm's suggested fix is a major downgrade of drizzle-kit → accepted.
- Unused dependencies: none. Dead code: none removed (unreferenced exports are version constants and types used in their own modules). The Hevy client stays as tested, optional code (ADR-0005, roadmap R11).
- TypeScript strict: clean. Migrations: `drizzle-kit check` OK; the schema matches the four migrations exactly (no drift); no schema change in this release.
- Production configuration: binds to 127.0.0.1; `poweredByHeader: false`; request logging off; `no-store` on all non-static responses; `DEMO_MODE` refused in production.
- Calculations: formulas unchanged. Reviewed time-zone/day boundaries (F-13), missing-data handling (null, never 0), units and claims; docs and UI already label estimates and app-chosen weights and state "not medically validated".
- iOS portability (branch `ios-feasibility`, unchanged): before real data is stored on the phone, enable on-device database encryption (`iosIsEncryption: false` in the POC), iOS Data Protection and Keychain storage, and pin its actions to commit SHAs.

## 5. Verification
| Check | Result |
|---|---|
| TypeScript (`npm run lint`) | clean |
| Unit + integration (`npm test`) | **244 / 244** passed (18 files; 20 new security/time tests) |
| E2E + accessibility (`npm run test:e2e`, axe WCAG 2 A/AA) | **21 / 21** passed (iPhone dark, iPhone light, desktop) on the fictional demo DB |
| Production build (`npm run build`, no secrets present) | passed |
| Production smoke test (`next start`, isolated home, throwaway secrets) | **24 / 24**: health endpoint, headers + CSP, 401/redirect, cross-origin login/logout/mutation refused, login, logout revocation, other session unaffected, legacy cookie refused, Serve without identity / forged Host / Funnel refused, identity allowed, brake locks and survives restart, revocation survives restart |
| Browser pass on the production build | all 11 pages 200, client JS works, **no CSP violations or console errors** |
| Secret scan | gitleaks: history 0, commit candidates 0, Actions logs 0, artifacts 0 |
| Dependency audit | production 0; dev 4 moderate (accepted, §4) |
| CI on GitHub | passed on the release PR (#1: push and pull-request runs) and on `main` after the merge (both jobs green) |

**Real data:** no test, build or smoke run touched the owner's runtime folder (it does not exist on the development PC; every run used a temp home). No real data, log, database or configuration was uploaded to GitHub, CI, the PR or the release.

**Production PC:** not reachable from the development PC. The deployment runbook with a verified backup first is in [DEPLOYMENT → Upgrading](DEPLOYMENT.md); after it, the PC browser and the iPhone sign in once.

## 6. v0.7.0 release checks (2026-11-28)
v0.7.0 adds four views (health monitor, calendar, daily timeline, training planner) and one mutating route, `POST /api/training/plan`. No dependency, database schema or security control changed. The training plan is stored in the existing `settings` table.

| Check | Result |
|---|---|
| TypeScript, unit + integration | clean · **268 / 268** (24 new in `tests/unit/insights.test.ts`) |
| E2E + axe (iPhone dark, iPhone light, desktop; fictional demo DB) | **27 / 27**, including the four new pages, timeline interval selection and a plan adjustment; no horizontal overflow |
| Production build | passed |
| Production smoke test (isolated home, throwaway secrets) | **46 / 46**: the v0.6.0 checks plus every new page requires login and renders on an empty database (including both 2026 DST days in the timeline). The plan API refuses cross-origin (403), unauthenticated (401) and invalid bodies (400), and saves, overrides and removes a plan. |
| Browser pass on the production build | 16 pages (the new ones included): no CSP violations or console errors |
| Secret scan | gitleaks: full history (all refs) 0; `src`, `scripts`, `tests`, `docs` 0 |
| Dependency audit | production 0; dev unchanged (the accepted esbuild advisory, §4) |
| New route review | session + same-origin guard (`guardMutation`); Zod schema (7-day split, names ≤ 40 characters, fixed category enum, ISO date); stored value re-normalised by `normalisePlan`; no provider data touched |

**Not verified:** v0.7.0 has not run on real data or on the production PC, because that PC is not reachable from the development PC. Deploy with the backup-first runbook ([DEPLOYMENT → Upgrading](DEPLOYMENT.md)).

## 7. v0.7.1 release checks (2026-11-28)
v0.7.1 expands body-weight tracking.
- **Routes:** three mutating routes (`POST/PATCH/DELETE /api/weight`, `POST /api/weight/morning`, `POST /api/weight/phases`).
- **Migration:** one additive migration (`0004_weight_tracking`: two new tables). No dependency or security control changed.
- **User-entered data:** notes, the daily morning choice and phases. All of it is local only and covered by backup/restore, export and delete-all.

| Check | Result |
|---|---|
| TypeScript, unit + integration | clean · **290 / 290** (22 new). Includes the upgrade from a 0.7.0 database (existing weigh-ins survive migration 0004) and backup/restore, export and delete-all of the new data |
| E2E + axe (iPhone dark, iPhone light, desktop; fictional demo DB) | **33 / 33**: quick log from Today, dashboard ranges and chart inspection, phase edit, history edit and designation, weight calendar; no horizontal overflow |
| Production build | passed |
| Production smoke test (isolated home, throwaway secrets) | **69 / 69**. Weight pages require login and render with no data. The weight API refuses cross-origin (403), unauthenticated (401), out-of-range, future-dated and over-long-note requests (400). A morning log is corrected in place, unknown entries return 404, and phases are validated with overlaps refused |
| Browser pass on the production build | 19 pages: no CSP violations or console errors |
| Secret scan | gitleaks: full history 0; `src`, `scripts`, `tests`, `docs` 0 |
| Dependency audit | production 0; dev unchanged (§4) |
| New route review | every mutation uses `guardMutation` (session + same origin) and a Zod schema (kg 25–350, ISO dates, note ≤ 200, rate ±2 kg/week, phase kind enum, UUID ids). Google weigh-ins cannot be edited or deleted; only Baseline's own manual rows are changed |

**Not verified:** not yet run on real data or on the production PC (not reachable from the development PC). Deploy with the backup-first runbook; the migration runs on start after the backup.

## 8. v0.8.0 release checks (2026-11-28)

v0.8.0 adds nutrition: a food diary, barcode scanning, Open Food Facts lookups, a food library, recipes, targets, trends and water.

### Security-relevant changes
- **First new outbound service since Google:**
  - Open Food Facts receives only barcodes and the search words you submit. In-store codes are never sent.
  - Requests run server-side, rate-limited, with an 8 s timeout, no redirects, and a 2 MB response cap.
- **Permissions-Policy:**
  - `camera=()` → `camera=(self)` for the scanner.
  - Microphone and geolocation stay off. No frame can use the camera (`frame-ancestors 'none'`, `X-Frame-Options: DENY`).
- **CSP:** unchanged. Product images are proxied, so `img-src` stays `'self'`, and the decoder is pure JavaScript (no `wasm-unsafe-eval`).
- **New dependency:** `@zxing/library` 0.23.0 (Apache-2.0, one dependency `ts-custom-error`). It is loaded only on the client when the scanner opens.
- **New routes:**
  - `POST /api/food/{lookup,search,foods,diary,recipes,water,settings}` and `GET /api/food/image/[id]`.
  - Every POST uses `guardMutation` (session and same origin) and a Zod schema. Lookups are POST because they can cause an outbound request.
  - The image route requires a session, accepts only a 32-hex-character id and answers with `nosniff`, `default-src 'none'; sandbox` and `no-store`.
- **Untrusted provider data:**
  - Text has control and bidi characters stripped and is capped.
  - Numbers must be finite and within physical bounds.
  - The image host is allow-listed, images are capped at 300 KB and checked by magic bytes.
  - Unknown fields are dropped; React escapes all text.
  - Search input is stripped of query syntax, and LIKE wildcards are escaped.
- **New personal data:**
  - The food library, diary, recipes, water log, cache and images are in the same SQLite file.
  - All of it is covered by backup/restore and delete-all; everything except images is in the CSV export (integration-tested).
- **Migration:** additive (`0005_nutrition`, eight tables). Upgrades from a 0.7.0 database (applying 0004 and 0005) and from 0.7.1 are both tested.

### Checks

| Check | Result |
|---|---|
| TypeScript, unit + integration | clean · **323 / 323** (33 new). Coverage:<ul><li>mocked Open Food Facts: 200, 404, 429, 503, invalid JSON, network error, rate limit</li><li>provider outage with a stale cache</li><li>duplicate barcodes and names</li><li>local corrections versus the provider record</li><li>diary history unchanged after a food is edited, refreshed or deleted</li><li>energy balance only on complete days</li><li>migrations</li><li>backup, export and delete-all of the nutrition tables</li></ul> |
| E2E + axe (iPhone dark, iPhone light, desktop; fictional demo DB) | **42 / 42** (9 new across 3 projects). The last full local run passed 41 / 42. The failure was in the 0.7.1 weight test: its text match became ambiguous when the demo's observed rate rounded to the same value as the target (fixed with `.first()`). After the fix the affected tests passed 12 / 12, and CI runs the full suite on the PR. Flows:<ul><li>not-found barcode → enter from the label → log</li><li>demo product lookup with source attribution</li><li>edit, quick calories, water, complete day</li><li>planned food on a future day</li><li>trends, food detail with missing values</li><li>recipe with cooked weight</li><li>food calendar, report section</li><li>unauthenticated API checks</li></ul>Two contrast issues found by axe were fixed: badge text and danger buttons |
| Production build | passed |
| Production smoke test (isolated home, throwaway secrets, no network lookups) | **109 / 109** (40 new):<ul><li>Permissions-Policy value</li><li>the 8 nutrition pages require login and render with no data</li><li>lookup: cross-origin 403, unauthenticated 401; invalid and in-store codes are answered locally</li><li>validation: implausible values, bad check digits, bad meal ids and out-of-range water are refused</li><li>duplicate barcode returns 409</li><li>diary log and complete; a future day cannot be marked complete</li><li>targets validated</li><li>image route: 401 / 404</li></ul> |
| Browser pass on the production build | 23 pages: no CSP violations or console errors |
| Secret scan | gitleaks: full history 0; working tree 0 outside git-ignored build caches (`.next`, `.tools`) |
| Dependency audit | production 0; dev unchanged (4 moderate via `drizzle-kit` → esbuild, dev server only, as in §4) |
| Real-data coverage research | 85 + 50 + 42 public barcodes looked up live (≤ 9 requests/min). Results: [NUTRITION_RESEARCH](NUTRITION_RESEARCH.md). No personal data was involved |

### Not verified
- **Camera scanning on a real iPhone.** It needs Tailscale HTTPS, which is still blocked (PROJECT_STATUS, next action 2). Headless browsers have no camera, so the photo and typed-barcode paths were tested instead, and the camera path was checked manually only up to "no camera available".
- **Real-data deployment.** v0.8.0 has not run on the production PC, which is not reachable from the development PC.
- **Accuracy of Open Food Facts values against packaging.** No packaging was available.

## 9. v0.8.1 release checks (2026-11-28)

v0.8.1 is a stability and validation release. It adds no new routes, dependencies or migrations, and changes no security control.
- **Calculation change:** `interval-sum@2` uses one source per day for interval streams.
- **New tools:** the `check:analytics` data-quality report (counts only) and the portability guard for `src/lib`.

| Check | Result |
|---|---|
| TypeScript, unit + integration | clean · **358 / 358**: 8 stress-validation tests over 100+ read models, including every past schema; 27 portability checks |
| E2E + axe (3 projects, fictional demo DB) | **42 / 42**. The axe helper now waits for the page title after client navigation (a timing flake, not an accessibility issue) |
| Production build | passed |
| Production smoke test | **109 / 109** |
| Browser pass on the production build | 23 pages: no CSP violations or console errors |
| Secret scan | gitleaks: history and working tree 0 outside git-ignored build caches |
| Dependency audit | production 0; dev unchanged |

**Not verified:** real data. The production PC is not reachable from the development PC. The real-data checklist is [VALIDATION §2](VALIDATION.md).

## 10. v0.9.0 release checks (2026-11-29)

v0.9.0 is a UI and UX polish release: layout, states, focus and touch targets.
- No new routes, dependencies, migrations, calculations or security controls.
- The new error page shows no error details; the digest is only a reference.

| Check | Result |
|---|---|
| TypeScript, unit + integration | clean · **358 / 358** |
| E2E + axe (3 projects, fictional demo DB) | **42 / 42**. A first run crossed midnight after seeding, which broke date-relative demo data; a re-seed and full re-run passed |
| Visual review | screenshots of 21 pages at 375 / 393 / 430 pt, light; dark at 393 pt. Issues found and fixed: CHANGELOG 0.9.0 |
| Production build | passed |
| Production smoke test | **109 / 109** |
| Browser pass on the production build | 23 pages: no CSP violations or console errors |
| Secret scan · dependency audit | gitleaks 0 · production 0 |

**Not verified:** your own review on the iPhone. Screenshots come from Chromium with iPhone device profiles, not Safari on a device.

## 11. v0.9.1 release checks (2026-11-29)

v0.9.1 reworks information architecture and UX: navigation, page structure, surfaces and colour tokens.
- **Unchanged:** routes, APIs, calculations, migrations, settings format and security controls.
- **New:** one new page, `/progress` (a hub of links plus a weight summary).
- **Kept:** saved Today layouts.

| Check | Result |
|---|---|
| TypeScript, unit + integration | clean · **358 / 358** |
| E2E + axe (3 projects) | **42 / 42**. Solid surfaces exposed contrast that glass had hidden, so these colours were darkened: `--ink-4` (2.0 → ≥ 4.5:1), `--warn`, `--danger`, the demo banner, the Manual badge and a demo-only disabled button. Navigation and disclosure steps were updated in the tests |
| Visual review | before/after screenshots on fictional data at 375, 393 and 430 pt, desktop, light and dark, populated and **empty** database |
| Bug found in review | the Health hub said "All 12 within your normal" on an empty database. It now counts only measurements that have a range ("Normal ranges still calibrating"), with a smoke check |
| Production build | passed |
| Production smoke test | **116 / 116**, including /progress, /health and /sleep on an empty database |
| Browser pass on the production build | 24 pages: no CSP violations or console errors (the check now waits for the login navigation to finish) |
| Secret scan · dependency audit | gitleaks 0 · production 0 |

**Not verified:** review on a physical iPhone in Safari.

## 12. v0.9.2 release checks (2026-11-30)

v0.9.2 is performance and architecture preparation. **Unchanged:** routes, APIs, calculations, migrations (none
added), settings format, dependencies and security controls. **Changed:** query and write paths with proven identical
output, Journal/Goals back links from Today, and the weight DataPort proof of concept.

| Check | Result |
|---|---|
| TypeScript, unit + integration | clean · **373 / 373** (new: store-upsert, derive-dates, data-port, nav) |
| E2E + axe (3 projects) | **42 / 42**, incl. back navigation from Today and from Progress |
| Output identity | all 27 read models identical before/after on 30-day, 90-day, 1-year and 3-year fictional databases (except the removed, unused `days` field); HTML of 9 pages identical on the demo database except the intended Journal links; weigh-in API responses identical |
| Production build | passed (the file-tracing warnings for `auth-state.ts` predate this release) |
| Production smoke test | **113 / 113**, now a script (`scripts/release/smoke.ts`): headers and CSP, no-store, tailnet gate (Funnel, proxy without identity, forwarded host), login gate on 22 pages, 2 GET and 9 POST endpoints incl. delete-all and export, login, cookie flags, a crawl of every page from Today (131 pages demo, 93 empty), same-origin checks, logout revocation, login brake across a restart |
| Browser pass on the production build | `scripts/release/browser-pass.ts`: 131 pages, **0** CSP violations, page errors, console errors or external requests (detector verified with a deliberately blocked image) |
| Secret scan · dependency audit | gitleaks 8.30.1 (checksum-verified): full history of all refs and the staged release **0 findings** · `npm audit --omit=dev` **0** |
| Data used | fictional only: demo database and generated stress databases in a temporary folder outside the repo; the measurement servers refused every outbound connection |

**Not verified:** real-data timings on the production PC; a physical iPhone.

## 13. v0.9.3 release checks (2026-12-01)

v0.9.3 adds offline generic foods (ANSES-CIQUAL 2025, licence checked), one local food search, faster logging with
undo, daily routines and supplements. **Changed:** one additive migration (`0006`, eight new tables), new APIs
`/api/food/routines` and `/api/supplements` (same session and same-origin guards), search response shape (both
callers updated). **Unchanged:** dependencies, security controls, existing tables and calculations.

| Check | Result |
|---|---|
| TypeScript, unit + integration | clean · **408 / 408** (new: food search ranking, generic library, routines, supplements, generic recipe ingredients, 0.9.2 → 0.9.3 upgrade) |
| E2E + axe (3 projects) | **48 / 48** (46 in the full run; the v0.9.3 walk-through passed on all three projects after a test fix for state shared between projects). Found and fixed on the way: recipe ingredient search was empty after the search change (real bug); two tests depended on the day of the month or on another project's data |
| Search latency | 14–25 ms median, ≤ 33 ms p95 per query on a fictional 1-year database (1,512 foods + 359 generic), barcode < 2 ms ([PERFORMANCE](PERFORMANCE.md)) |
| Resource limits | one Playwright worker, heap caps (2–3 GB), timeouts on every heavy step, free-disk check, temporary databases deleted; the first full E2E run was stopped by the system for low memory (other applications) and only restarted on request |
| Production build | passed (file-tracing warnings only in the existing runtime-home, auth-state, delete and export code; none in new code) |
| Production smoke test | **121 / 121**, now including the login gate for `/nutrition/routines`, `/nutrition/supplements`, `/api/food/routines` and `/api/supplements`; crawl 134 pages demo, 95 empty |
| Browser pass on the production build | 134 pages, **0** CSP violations, page errors, console errors or external requests |
| Secret scan · dependency audit | gitleaks 8.30.1: full history of all refs and the staged release **0 findings** · `npm audit --omit=dev` **0** |
| Data used | fictional only: demo database, a temporary 1-year stress database (deleted); CIQUAL source files kept outside the repo |

**Not verified:** your own routines and supplements on the production PC (they start empty); a physical iPhone.
