# Baseline iOS feasibility app, v2

A test harness, not the Baseline UI. It proves on your own iPhone, for €0, what a standalone Baseline needs. It shows statuses and counts only, never health values. It keeps no health data: the sync-timing test deletes what it fetched.

- Plan and inventory: [docs/NATIVE_MIGRATION.md](../docs/NATIVE_MIGRATION.md).
- Device gates G1–G10: §6 of that document.

**A successful build proves nothing about the iPhone.** Every card below has to be checked on the device.

| Card | Question | Gate |
|---|---|---|
| 1 Installed via SideStore | Does a free Apple ID install an IPA built for free on GitHub? | G1 |
| 2 Local SQLite | Does data survive relaunch, **update** (install a newer build over it) and the **7-day re-sign**? Speed of one day of 3-second heart rate | G2 |
| 3 Keychain | Does a Keychain value survive update and re-sign? | G4 |
| 4 Native HTTP | Is Google reachable without CORS? | — |
| 5 Google OAuth | Does an **iOS client (PKCE, no secret)** get the `googlehealth.*` scopes, refresh, and read data? **Sync timing:** the last 24 h of heart rate fetched with **Baseline's own** client, filters and normaliser | G5, G6 |
| 6 Background refresh | Does iOS run `BGAppRefreshTask` for a sideloaded app? | G10 |
| 7 HealthKit | Does a free Apple ID allow the HealthKit entitlement? (`-HealthKit` IPA only) | — |
| **8 SQLCipher** | Is the database encrypted (file header not "SQLite format 3"), with a random key kept in the Keychain? Does it reopen after update and re-sign? | G3 |
| **9 Data Protection** | Which iOS file protection class do the database files have? | G3 |
| **10 SQL features** | `json_extract`, window functions and `date()` work in the phone's SQLite | — |
| **11 Baseline's calculations** | `src/lib` from `main` (barcodes, nutrients, recipes, energy balance, Open Food Facts parsing, weight trend, ranges, sleep score, ACWR, time zones and DST) gives **identical results** on the phone and in Node on CI | — |
| **12 Open Food Facts** | Baseline's provider code looks up a public barcode from the phone | G7 |
| **13 Native scanner** | Camera permission, scanning a real product (Apple's camera stack via the official `@capacitor/barcode-scanner`), torch, then lookup | G8 |
| **14 Offline** | Local data opens in Airplane Mode | G9 |

Cards 8–14 are new in v2. The bundle ID is the same as v1 (`app.baseline.poc`), so installing v2 over v1 is itself an update test.

## Build (no Mac needed)
- **When it runs:** every push to `ios-feasibility-2` that touches `ios-poc/`, `src/lib/` or the provider code. You can also start it by hand: **GitHub → Actions → iOS feasibility build v2 → Run workflow**.
- **Where it runs:** GitHub's free macOS runner (free for public repositories).
- **What it produces:**
  - Download the artifact `baseline-poc2-<run>`. It contains `Baseline-POC-<run>.ipa` and `Baseline-POC-HealthKit-<run>.ipa`.
  - The artifact is kept for 30 days and contains no secrets and no data.
  - The build fails if a secret-like string appears in the web bundle.
- **Not signed** with any Apple certificate: SideStore signs it on your phone with your free Apple ID.

## Install: Windows PC, once

1. **Install iTunes** from the Microsoft Store (it provides the Apple USB driver). You don't need to sign in to iTunes.
2. **Download iloader** (open source) from <https://github.com/nab138/iloader/releases>.
3. **Connect the iPhone by USB.** Unlock it and tap **Trust this computer**.
4. **Install SideStore with iloader:**
   - Open iloader and sign in with your Apple ID. A separate free Apple ID just for signing is a good idea.
   - Choose **Install SideStore**. iloader also places the pairing file SideStore needs.
5. **On the iPhone:**
   - **Trust your Apple ID:** Settings → General → VPN & Device Management → your Apple ID → **Trust**.
   - **Turn on Developer Mode:** Settings → Privacy & Security → Developer Mode → **On**. The phone restarts.
   - **Install LocalDevVPN** from the App Store (free) and **connect it**. SideStore needs it to sign apps on the phone.
   - **Open SideStore** and sign in with the same Apple ID.

Reference: the SideStore installation guide, <https://docs.sidestore.io/docs/installation/install>.

## Install the feasibility app
1. Copy `Baseline-POC-<run>.ipa` to the iPhone: Files via iCloud Drive or OneDrive, AirDrop from a Mac, or a USB file-sharing app.
2. In **SideStore → My Apps → +**, choose the IPA. LocalDevVPN must be connected.
3. Open **Baseline POC**. Without Google set up, cards 1, 2, 4, 8, 10, 11 and 12 should already show results.

## Test protocol (about 20 minutes, plus a day for background and a week for re-signing)

| Step | Do | Expect |
|---|---|---|
| 1 | Open the app; close it (swipe up); open again | 2: launches + 1 · 3: PASS · 8: "reopened 1×" · 9: a protection class |
| 2 | Card 13 → **Scan a barcode** → allow the camera → scan a supermarket product | 13: PASS with the code; product name if Open Food Facts knows it |
| 3 | Airplane Mode **on** → close and reopen the app | 14: PASS (local data read offline). Network cards fail; that is expected |
| 4 | Airplane Mode off. **Google** (only if you want to test gates G5/G6): see below | 5: PASS; then **Sync timing** gives the seconds for 24 h of heart rate |
| 5 | Install a **newer build** (re-run the workflow, install the new IPA over the old one) | 2: "Updated from build … data kept" · 3, 8 still pass |
| 6 | SideStore → My Apps → tap the **7 DAYS** counter of Baseline POC (forces a re-sign) → reopen | 2, 3, 8 still pass |
| 7 | Leave Background App Refresh on; use the phone normally for a day; reopen | 6: ran ≥ 1× (best effort; not required for v1.0) |
| 8 | (Optional) install `Baseline-POC-HealthKit-<run>.ipa` | SideStore refuses it, or the app asks for Health access. Both answers are useful |

### Google set-up for card 5 (optional; no secret involved)
1. Open the Google Cloud console, in **the same project as the web app** → Google Auth Platform → Clients → **Create client → iOS**.
2. Set the bundle ID to `app.baseline.poc` and create the client. An iOS client has **no secret**.
3. In a terminal in the repo, run `./.tools/gh/bin/gh.exe variable set GOOGLE_IOS_CLIENT_ID` and paste the client ID when asked. The ID is not a secret; the variable only keeps it out of the code.
4. Re-run the workflow, install the new IPA over the old one, open card 5 and tap **Connect Google**.

## Reporting
Send the card statuses: text, or screenshots, which show no health values. Results go into `docs/NATIVE_MIGRATION.md` §6 as **verified on device**, card by card. A card that was not run stays "pending". Nothing is marked passed from a build alone.
