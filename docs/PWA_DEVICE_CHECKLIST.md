# PWA proof of concept: iPhone installation and device checklist

Everything here is **pending** until you have done it on your own iPhone. Automated tests in a desktop browser do not
prove iPhone behaviour. Use fictional values; the proof of concept is not your Baseline app. Fill in the result column
(✓ / ✕ / note) and the iOS version.

**URL:** https://timoplts.github.io/Health-dashboard/ · iOS version: ______ · date: ______

## A. Install (G1, G2, G3)

| # | Step | Expected | Result |
|---|---|---|---|
| A1 | Open the URL in **Safari** | The Baseline dashboard loads over HTTPS (padlock) | |
| A2 | Share → **Add to Home Screen** → Add | A Baseline icon (red line on graphite) appears | |
| A3 | Open Baseline **from the icon** | No Safari address bar; card 1 shows ✓ Pass "standalone" | |
| A4 | Rotate, dark/light mode (Control Centre) | Content respects the notch and home indicator; both themes readable | |

## B. Storage and database (G4, G11)

| # | Step | Expected | Result |
|---|---|---|---|
| B1 | Card 3 | Engine **"SQLite (OPFS, opfs-sahpool)"**. If it says "in memory + IndexedDB copy", note the reason shown | |
| B2 | Card 3 → Run database test | 8 green steps | |
| B3 | Card 2 → Request persistent storage | Note: persisted true / false, and the quota shown | |
| B4 | Log a fictional weight and a food (bottom section). **Force-quit** the app (swipe up), open it again | Data still there; card 3 "Survives restart: yes", ✓ Pass | |
| B5 | Restart the iPhone, open the app | Data still there | |
| B6 | Open the same URL in a normal Safari tab | Note: does Safari show the same data? (Expected: **no**, separate storage) | |

## C. Offline (G5, G12)

| # | Step | Expected | Result |
|---|---|---|---|
| C1 | Turn on **Airplane Mode**, force-quit, open the app | The app opens; card 4 ✓ Pass | |
| C2 | Offline: log a weight, search "rijst" and add it, Apply demo routine, tick the supplement | All saved; no errors | |
| C3 | Offline: card 7, look up 3017624010701 | "Internet access is required…" | |
| C4 | Turn your PC **off**, Airplane Mode off, repeat B4 | Works without the PC (G12) | |

## D. What deletes the data (G11), at the end, after a backup

| # | Step | Expected | Result |
|---|---|---|---|
| D1 | Make a backup (E1), then Settings → Safari → Clear History and Website Data; open the app | Note: data kept or gone? | |
| D2 | Delete the Home Screen icon, re-add it from Safari, open it | Note: data gone? (Expected: yes). Restore the backup (E3) | |

## E. Backup and restore (G9)

| # | Step | Expected | Result |
|---|---|---|---|
| E1 | Card 9: passphrase (fictional is fine) → Create encrypted backup → **Save to Files** | File `baseline-<date>.baseline-backup` in Files | |
| E2 | Delete a diary entry, then Restore a backup → pick the file, **wrong** passphrase | "Wrong passphrase, or the file was changed or damaged."; nothing changed | |
| E3 | Same with the right passphrase | "Restored…", the entry is back | |
| E4 | Card 9 → Run automatic test | 5 green steps; note how long it took | |

## F. Google Health (G6, G7): the critical test

One-time setup in the Google Cloud console, project of your Baseline Google client:
- APIs & Services → Credentials → Create credentials → **OAuth client ID** → type **Web application**, name "Baseline PWA".
- Authorized JavaScript origins: **`https://timoplts.github.io`** (exactly, no path, no trailing slash). No redirect URIs are needed.
- No client secret is used; do not copy it anywhere.
- The consent screen stays in Testing with your account as test user, like your Windows client.

| # | Step | Expected | Result |
|---|---|---|---|
| F1 | Card 5: paste the **client ID** (ends in `.apps.googleusercontent.com`) → Save | "Client ID saved." | |
| F2 | **In the installed app**: Connect | A Google window opens; choose the account; consent to the 4 read-only Google Health scopes | |
| F3 | Back in the app | ✓ "Connected", "access for 60 more min". If instead "window was closed / could not open": **note exactly what you saw** (this decides the architecture) | |
| F4 | Card 6 → Test the API | Two green lines: identity HTTP 200, dailyRollUp HTTP 200 with day buckets (no values shown) | |
| F5 | Force-quit, reopen, card 5 | "not connected" (the token is never stored) → Connect again: note whether it needs a consent screen or only a brief window | |
| F6 | Use another account | The account chooser appears | |
| F7 | Revoke → then check https://myaccount.google.com/permissions | Access removed for the app | |
| F8 | Optional: same test in a Safari tab | Note any difference with the installed app | |

## G. Food scanning (G8)

| # | Step | Expected | Result |
|---|---|---|---|
| G1 | Card 8 → Scan with camera → allow the camera | Rear camera preview | |
| G2 | Scan an EAN-13 product (any packaged food) | Code + format shown, "switched off"; the camera indicator turns off | |
| G3 | Card 7 → Look up (filled in from the scan) | Product name from Open Food Facts | |
| G4 | An EAN-8 or a UPC code (e.g. an American product), if you have one | Recognised | |
| G5 | Use a photo → take a picture of a barcode | Code recognised (or a clear "no barcode found") | |
| G6 | Deny camera permission once (Settings → Safari → Camera → Deny), try again | "Camera permission was refused." (then allow it again) | |

## H. Update (G10): pwa-poc-2

| # | Step | Expected | Result |
|---|---|---|---|
| H1 | Open the app after a new deployment (or card 10 → Check for update) | Banner "A new version of Baseline is ready." | |
| H2 | Install update | The app reloads; card 10 ✓ "Data kept", versions "old → new", migrations "p001_pwa_meta, p002_update_check"; "Your entries" shows the counts from before; your entries still in the logging section | |
| H3 | Card 6 → Test the API (after Connect) | Two green lines (fixed in pwa-poc-2: the button now turns on after connecting) | |

## I. Your verdict (G11)

After reading [PWA_FEASIBILITY §5–§6](PWA_FEASIBILITY.md): is the storage and security trade-off acceptable for your
health data? ______
