# Baseline on iPhone: installation, Google, migration

**App:** https://baseline-healthapp.github.io/ (release candidate `1.0.0-rc.1`; v1.0 is declared only after the owner's
iPhone acceptance tests, [PWA_ACCEPTANCE.md](PWA_ACCEPTANCE.md)).

## 1. Install (everyone)

1. Open the address above in **Safari** on the iPhone.
2. Share → **Add to Home Screen** → Add.
3. Open Baseline **from the Home Screen icon**, not from Safari. The Home Screen app has its own storage, separate from Safari.

**On the first start:**
- Baseline opens Settings.
- Connect Google Health, or restore a backup or your Windows data.

## 2. Google Health (one-time setup by the owner)

Baseline asks Google for access from the phone itself (Google Identity Services). There is no server and no client secret.

**Steps in the Google Cloud console, in the project of your Baseline Google client:**
1. APIs & Services → Credentials → your **Web application** client (created for the feasibility test), or create one.
2. **Authorized JavaScript origins:** add `https://baseline-healthapp.github.io`. Origins only: no path, no trailing slash. Keep `https://timoplts.github.io` while the feasibility app is still in use.
3. No redirect URIs are needed. Do not copy the client secret anywhere.
4. **OAuth consent screen:** stays in **Testing**. Add every person who will use Baseline as a **Test user** (up to 100 Google accounts). They will see Google's "unverified app" notice, which is expected for a personal project.
5. **Optional, so nobody has to paste the client ID:**
   - in the organisation repository: Settings → Secrets and variables → Actions → **Variables** → New repository variable;
   - name `GOOGLE_CLIENT_ID`, value the client ID (`…apps.googleusercontent.com`; a public identifier, not a secret);
   - the next release carries it as the default. Anyone can still enter another one in Settings.

**On the phone:**
- Settings → Connections → Google Health → (paste the client ID if asked) → **Connect Google** → choose the account → allow the four read-only Google Health permissions.
- Then tap **Sync**.

**What to expect:**
- **First import:** goes back 1 year by default (Settings → Sync → "First import goes back"). It takes several minutes, so keep the app open. If you close it, the next sync continues where it stopped.
- **Access lasts about an hour.** Browser apps get no refresh token from Google:
  - after the hour, the next tap on Sync opens Google's sign-in again (usually one tap, no new consent);
  - while the app is open and access is still valid, it also syncs automatically at the interval set in Settings.
- **No background sync:** iOS gives web apps no background time.
- **One Google account per Baseline:** the first account you connect is recorded. Connecting a different account is refused, so two people's health records never mix. To start over with another account: Settings → Your data → Delete.

**If Google says "Error 400: origin_mismatch"** ("the app does not comply with Google's OAuth 2.0 policy"): Google
does not accept the app's address for this OAuth client. Baseline sends exactly `https://baseline-healthapp.github.io`
and the client ID shown in Settings. In the Google Cloud console, check:
- **The client:** the one whose Client ID matches Settings, not another client of the project.
- **The list:** the address is under **Authorized JavaScript origins**, not under Authorized redirect URIs.
- **The spelling:** exactly that spelling: https, no path, no trailing slash.
- **Saved and active:** you clicked Save. Google can take a few minutes, sometimes longer, to apply it; removing and re-adding the origin and saving again resolved it on 2026-12-01.

## 3. Friends and family

- **Each person:**
  - installs Baseline on their **own iPhone**;
  - connects **their own** Google account (the owner adds it as a test user, §2.4).
- **Data:** each phone has its own independent database; nothing is shared, and the owner cannot see anyone's data.
- **No wearable?** Choose *Nutrition & weight* or *Fitness & lifestyle* when Baseline starts. Google is not needed for food, weight, routines, supplements, water, training plans, goals or habits. Anything can be turned on or off later in Settings → Personalize Baseline (turning off never deletes data).
- **One iPhone, one Baseline:** a single iPhone has one Baseline database, bound to one Google account (§2). Two people cannot each have their own Baseline on the same iPhone; the second account is refused rather than mixed in.

## 4. Moving your data from Windows (the owner)

1. **On the PC:** `npm run pwa:export-iphone`, and type a passphrase (at least 10 characters) into the hidden prompt.
   - **Output:** `%LOCALAPPDATA%\Baseline\exports\baseline-iphone-<date>.baseline-backup`, encrypted (AES-256-GCM).
   - **Unchanged:** the Windows database.
2. **Move the file** to the iPhone with AirDrop, a cable (Finder / iTunes file sharing) or a USB stick. Not through a cloud service, e-mail or GitHub.
3. **On the iPhone:** Baseline → Settings → Your data → enter the passphrase → **Restore…** → pick the file → confirm **Replace my data**.

| Included | Excluded |
|---|---|
| Manual weigh-ins, phases, goals; foods, corrections, barcodes, diary (with its nutrition snapshots), recipes, saved meals, routines and weekdays, supplements and their history, water, journal and habits, workout labels and exclusions, training plan, settings (targets, Today layout, preferences), cached products, and **all synced Google Health and Hevy data** | OAuth tokens, refresh tokens, the Hevy key, the app password, session secret and encryption key (never), raw provider responses. `npm run pwa:export-iphone` without `--full` also leaves out heart-rate samples (they can be synced again) |

**Checks:**
- the file is checked (integrity, Baseline tables) **before** anything is replaced;
- which Google account the data belongs to travels with it, so the phone only syncs that account into it.

## 5. Backups, updates and what deletes data

- **Backups:**
  - Settings → Your data → passphrase → **Back up to Files** (save to On My iPhone or iCloud Drive). Settings shows when the last backup was made.
  - **Restore…** replaces everything after a confirmation. A wrong passphrase or a damaged file is refused without changing anything.
- **Updates:** a new version downloads in the background and a banner offers **Restart** (pending saves finish first). Your data stays. Settings → App shows the installed and published versions and **Check for update**.
- **What deletes your data:**
  - deleting the Home Screen app;
  - Settings → Your data → Delete;
  - possibly Settings → Safari → Clear History and Website Data;
  - iOS under severe storage pressure, if the storage is not "Persistent" (Settings → App → Storage).
  - **Changing phones:** restore a backup on the new one.

**Keep a recent backup in Files.**

## 6. Limits of a browser app (honest list)

- **Sync:** no background sync, and Google access lasts about an hour (§2).
- **Storage security:** not the iPhone Keychain or an encrypted SQLite file. The data is protected by the iPhone's own encryption and passcode. Anyone who can unlock the phone and open Baseline can read it. Use a passcode or Face ID.
- **Hevy:** a key entered on the phone is stored in the app's storage.
- **App code is downloaded from the website:** a malicious release could read the stored data. Releases therefore deploy only after the owner approves them, from a tagged, tested build.
