# Baseline

A private, single-user health, training and nutrition app. It shows **Fitbit Air** data from the Google Health API in an iPhone-first, installable web app, with documented recovery, sleep and training-load metrics, a weight tracker, and a food diary with barcode scanning (Open Food Facts). No AI, ads, social or subscriptions. All personal data stays on your machine.

> Current state, problems, decisions and next actions: [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

Version **0.9.3** (nutrition: generic foods, routines, supplements; 0.9.2: performance and architecture preparation; 0.9.1: information architecture and UX overhaul; 0.9.0: UI and UX polish; 0.8.1: stability and validation; 0.8.0: nutrition & barcode scanning; 0.7.1: body weight tracker; 0.7.0: health monitor, calendar, daily timeline, training planner; [CHANGELOG](docs/CHANGELOG.md), [release audit](docs/RELEASE_AUDIT.md)).

## Run it (Windows)
Node 22 LTS or newer. No C++ build tools are needed (better-sqlite3 ships prebuilt binaries):
```powershell
npm ci --ignore-scripts; npm rebuild esbuild    # plain `npm ci` would try to compile better-sqlite3, see docs/TESTING.md
npm run configure      # hidden prompts: app password (+ Google OAuth client when you have it)
npm run dev            # development: http://localhost:3001 (bound to 127.0.0.1)
npm run service -- install; npm run service -- deploy   # production, auto-start, see docs/DEPLOYMENT.md
```
Secrets, the database, backups and reports live in `%LOCALAPPDATA%\Baseline`, **outside OneDrive and Git** (enforced; see [docs/SECURITY.md](docs/SECURITY.md)). This repository is public (free macOS CI for the future iPhone app): it contains code, docs and fictional test data only. Connecting accounts: [docs/SETUP_GOOGLE.md](docs/SETUP_GOOGLE.md).

UI preview with fictional data: `npm run db:seed-demo`, then `$env:DEMO_MODE=1; npx next dev`.

## Commands
| | |
|---|---|
| `npm run configure [-- status\|password\|google]` | manage local secrets (never echoed) |
| `npm test` · `npm run lint` · `npm run test:e2e` | tests · typecheck · Playwright + axe + screenshots (fictional demo data) |
| `npm run build` | production build (CI runs all checks plus a gitleaks secret scan on every push and PR) |
| `npm run sync` | CLI sync (schedulable via Task Scheduler) |
| `npm run probe:google` · `npm run probe:hevy` | real-data structure probes (no values) |
| `npm run food:coverage -- <barcodes>` | check how well Open Food Facts covers your own products (sends only barcodes) |
| `npm run backup` | consistent DB backup into the runtime folder |
| `npm run service -- status\|deploy\|restart\|logs` | production server (Task Scheduler + supervisor) |
| `npm run configure -- tailscale` | private HTTPS for the iPhone via Tailscale Serve |

## Docs
[Product](docs/PRODUCT_SPEC.md) · [Architecture](docs/ARCHITECTURE.md) · [API research](docs/API_RESEARCH.md) · [Metrics](docs/METRIC_INVENTORY.md) · [Calculations](docs/CALCULATIONS.md) · [Nutrition data research](docs/NUTRITION_RESEARCH.md) · [Data model](docs/DATA_MODEL.md) · [Design system](docs/DESIGN_SYSTEM.md) · [UX architecture](docs/UX_ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Deployment & iPhone](docs/DEPLOYMENT.md) · [Feature audit](docs/FEATURE_AUDIT.md) · [Testing](docs/TESTING.md) · [Validation](docs/VALIDATION.md) · [Roadmap](docs/ROADMAP.md) · [Overview & status](docs/PROJECT_STATUS.md) · [ADRs](docs/adr/)
