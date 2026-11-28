# ADR-0006: Food data from Open Food Facts, a local food library and snapshots

_Status: accepted (0.8.0, 2026-11-28)_

## Context

Baseline should be able to replace MyFitnessPal for one person in Belgium. The constraints:
- everything free;
- no personal data leaving the server;
- no AI;
- the app may later become a standalone iPhone app (Capacitor, local SQLite).

Food logging needs:
- barcode lookup with good Belgian coverage;
- name search;
- a personal library that works offline;
- history that does not change when a product is edited.

## Decision

1. **Open Food Facts is the only external provider.**
   - It is free and openly licensed (ODbL). Packaged Belgian supermarket products, including own brands, are mostly present ([NUTRITION_RESEARCH](../NUTRITION_RESEARCH.md)).
   - The provider sits behind a small interface (`FoodProvider`: `lookup`, `search`), so another free source can be added later. A bundled generic-food table such as CIQUAL is the likely candidate.
2. **Lookup order:** library → local cache → provider → manual entry.
   - Only a barcode or the search words are sent.
   - In-store (prefix 2) codes are never sent.
   - Requests stay under OFF's published limits: ≤ 10 reads and 6 searches per minute, 8 s timeout, search only on request.
3. **The server proxies product images** after validating host, size and magic bytes. The phone never contacts a third party, and CSP keeps `img-src 'self'`.
4. **The library is the source of truth for logging.**
   - Scanned products are saved with the list of fields you corrected; the provider record stays untouched in the cache.
   - Refreshes never overwrite corrected fields.
5. **Diary entries store a snapshot** of the food's values per basis unit. Recipes store ingredient snapshots. Editing or deleting a food never rewrites history.
6. **Pure logic lives in `src/lib/nutrition`.**
   - This covers barcodes, normalisation of provider JSON, nutrient arithmetic, recipes, summaries and energy balance.
   - These modules have no Node or database imports, so the iOS app can reuse them with a local SQLite store.
7. **Scanning runs in the browser.**
   - It uses the native `BarcodeDetector` where available, otherwise ZXing (`@zxing/library`, Apache-2.0, pure JavaScript, no WebAssembly, so CSP needs no `wasm-unsafe-eval`).
   - Live camera requires HTTPS (Tailscale HTTPS). Typing the number and decoding a photo work without it.
   - The future native app replaces the decoder behind the same `onCode(code, kind)` contract, for example with an ML Kit or AVFoundation Capacitor plugin.
8. `Permissions-Policy` changes from `camera=()` to **`camera=(self)`**. Microphone and geolocation stay disabled, and no third-party frame can use the camera.

## Alternatives considered

| Alternative | Why not (now) |
|---|---|
| USDA FoodData Central | API key (a secret to manage); US products |
| NEVO | redistribution restricted |
| Downloading the full OFF dump for offline search | several gigabytes and daily updates for a single user; the library and cache cover what you actually eat |
| zxing-wasm / other WebAssembly decoders | would need `wasm-unsafe-eval` in the CSP |
| Recomputing diary entries from the current food | silently rewrites history after a correction |

## Consequences

- Coverage depends on OFF volunteers. Fresh and butcher items need a one-time manual entry or an in-store code link.
- Product data is "as is". The UI states the source and licence, and lets you correct values locally.
- Food logs, recipes and water are new personal data. They are included in backup, restore, export and delete-all (integration-tested).
