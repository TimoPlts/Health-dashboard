# Baseline 1.0: iPhone acceptance tests

**Rules:**
- v1.0 is declared only when every row below passes on **your physical iPhone**.
- Automated tests ran in desktop Chromium on fictional data. They are not proof of iPhone behaviour.
- Fill in ✓ / ✕ / note.

**App:** https://baseline-healthapp.github.io/ · version under Settings → App · iOS: ______ · date: ______

## A. Installation and the PC switched off

| # | Step | Expected | Result |
|---|---|---|---|
| A1 | Safari → address → Share → Add to Home Screen; open it from the icon | Standalone (no Safari bar), Baseline icon; a fresh install opens the onboarding (an existing one opens Today) | |
| A2 | **Switch the Windows PC off** for every test below | Nothing depends on it | |
| A3 | Settings → App → Storage | Note "Persistent" or "Best effort"; tap "Ask iOS to keep the data" if offered | |

## A+. rc.3: header readability, adaptive app

| # | Step | Expected | Result |
|---|---|---|---|
| A4 | Today and Settings: the date above "Today" and "‹ Today" above "Settings" | Sharp and easy to read, clearly below the status bar | ✕ owner, iPhone, rc.3, 2026-12-02: top text still blurred (earlier same-day ✓ superseded) |
| A5 | Scroll a long page up | Content passes calmly under the status bar; the clock stays readable | ✕ owner, iPhone, rc.3, 2026-12-02: top text still blurred (earlier same-day ✓ superseded) |
| A6 | Scroll to the bottom of Today, Nutrition and Settings | The last controls can be reached above the tab bar | ✓ owner, iPhone, rc.3, 2026-12-02 |
| A7 | Settings → Personalize Baseline → *Nutrition & weight* | Tabs: Today · Nutrition · Weight · Progress; Today without rings; no Google prompts | ✓ owner, iPhone, rc.3, 2026-12-02 |
| A8 | Switch back to *Health & fitness* | All tabs and your synced data back, nothing lost | ✓ owner, iPhone, rc.3, 2026-12-02 |
| A9 | (optional) A friend without a wearable installs it fresh | Onboarding; works without Google | ✓ owner, iPhone, rc.3, 2026-12-02 |

### A++. rc.4: display test (Settings → App → Display test)

| # | Step | Result |
|---|---|---|
| X1 | Note the readout at the top (safe area, window, Home Screen app) | owner, iPhone, 2026-12-03: safe area top 62 / bottom 34, 402×874 @3x, Home Screen app yes, black-translucent. The "first header line" reading (−239 px) was a measurement bug: viewport position while Settings was scrolled; fixed to page coordinates |
| X2 | Turn on **Ruler at the top** only: which is the first number that looks sharp? | owner, iPhone, 2026-12-03: 0–60 heavily blurred, 80 slightly, **100 first sharp**; depends on screen position, not on the element (the ruler is our topmost layer) |
| X3 | Then one switch at a time (ruler may stay on), each time look at "‹ Settings", the date, and Today: which one makes the top text sharp? | |
| X4 | **Status bar style: default**: close Baseline completely (swipe it away) and reopen; any difference? | |

### A+++. rc.5: Concept D redesign

| # | Step | Expected | Result |
|---|---|---|---|
| D1 | Today (with your wearable) | Week strip, recovery card first, then weight / water / supplements quick actions; your saved Today layout below | |
| D2 | Tap the legend under the week strip → Protein, then Weigh-ins | Indicators change and stay after reopening | |
| D3 | Quick actions: water +, take a supplement, weight sheet | Each saves; numbers update | |
| D4 | Nutrition: week strip, Calories left with three macro bars, Log food, Scan, Favourites | All reachable at the top | |
| D5 | Tab bar | Compact glass capsule, readable over content, indigo active tab | |
| D6 | Both themes, a few detail pages (sleep, weight, foods, routines, supplements, settings) | Consistent and readable | |
| D7 | Settings → Personalize → *Nutrition & weight* | Today leads with nutrition; switch back afterwards | |

### A++++. rc.6: opaque status bar (header blur)

**Do not delete the Baseline icon from the Home Screen to retest:** that also deletes the data on this iPhone.

| # | Step | Expected | Result |
|---|---|---|---|
| S1 | After the update: Restart, then close Baseline completely (swipe it away) and reopen | — | |
| S2 | Settings → App → Display test: readout "Status bar in use" | "opaque, page starts below it" (top safe area 0 px) | owner, rc.6: translucent (iOS kept the installed style) |
| S3 | Today, Settings, Nutrition: the date line and "‹ Today" | Sharp; no large empty band at the top | |
| S4 | Status bar in light and in dark mode (Control Centre → appearance) | Clock readable; bar colour fits the page in both | |
| S5 | Only if S2 says "translucent" or S3 is still blurred: "Space above the header", + in 2 px steps | Smallest sharp value: ___ px | owner, iPhone, rc.6, 2026-12-03: status bar translucent; **sharp at 0 px** → rc.7 adds no spacing, keeps translucent |

### rc.7: final header check

| # | Step | Expected | Result |
|---|---|---|---|
| H1 | After the update: Today, Nutrition, Settings, the date line and "‹ Today", **light mode** | Sharp | |
| H2 | The same in **dark mode** | Sharp | |
| H3 | Display test readout: top safe area | Note the value: ___ px | |

### rc.8: simpler food logging and nutrition rings

| # | Step | Expected | Result |
|---|---|---|---|
| N1 | Nutrition → Add food → pick a food | Only amount and meal, then **Add to diary**; no time, no planned | |
| N2 | Log by barcode, a recipe, a saved meal, and apply a daily routine | Each counts straight away in the rings | |
| N3 | Open an entry: change amount, meal, day; delete one | All work; totals follow | |
| N4 | A day with food you planned in an earlier version | "Planned earlier, not counted"; **Count it** counts it, delete removes it; nothing changes otherwise | |
| N5 | Today and Nutrition rings, light and dark | Calories left at a glance; protein / carbs / fat readable; over target clearly shown | |
| N6 | Targets & meals → clear a macro target | That ring shows "No target", no progress | |
| N7 | rc.9: Nutrition and Today rings | Solid rings, no dots; they fill as you log food; over target clearly shown | ✕ owner, iPhone, rc.9, 2026-12-03: rings do not fill correctly |
| R1 | rc.10: Settings → App → Ring test, first section | Each ring filled by exactly its percentage; 100 % and 125 % complete, no gap || — ring test page removed in rc.12 after R4 was confirmed |
| R2 | Ring test, "Drawing methods compared": which columns look right? | (tells the cause: new / rc.9 / dash / conic) || — ring test page removed in rc.12 after R4 was confirmed |
| R3 | Ring test, "Your values today": eaten, target, "ring receives" | Match the diary; log, edit or delete a food and come back: they follow || — ring test page removed in rc.12 after R4 was confirmed |
| R4 | Today and Nutrition: calories, protein, carbs, fat rings | Match R3's percentages || ✓ owner, iPhone, rc.11, 2026-12-07: nutrition rings work correctly |
| T1 | rc.11: Nutrition → Targets & meals: swipe up inside the sheet | It scrolls to the end; Save is always visible at the bottom || ✓ owner, iPhone, rc.11, 2026-12-07: can scroll |
| T2 | Tap a target field (keyboard opens) | The field and Save stay visible above the keyboard | |
| T3 | Enter calorie and macro targets, Save | Sheet closes; the rings on Nutrition and Today use the new targets at once || ✓ owner, iPhone, rc.11, 2026-12-07: targets saved |
| T4 | Close Baseline completely and reopen | Targets still there (sheet and rings) | |
| T5 | Other sheets: edit an entry, add food, Goals, a supplement, Customise Today | Every button reachable; swipe down on the title still closes | |
| P1 | rc.12: Today: recovery ring and goal rings | Smooth solid track with one continuous arc; no dots anywhere | |
| P2 | A ring without data or still calibrating (e.g. recovery in the first days, an unmet bedtime goal) | Smooth neutral ring, no dots, no fill | |
| P3 | Sleep, Goals, Cardio rings and the day rings in the week strip | Same smooth look; each fills by its percentage; nutrition rings unchanged | |

## B. Windows → iPhone migration (real data, after B0)

| # | Step | Expected | Result |
|---|---|---|---|
| B0 | Before real data: confirm A1–A3 and the security notes in PWA_INSTALL §6 are acceptable to you | — | |
| B1 | On the PC (before switching it off): `npm run pwa:export-iphone`, move the file by AirDrop or cable | File in Files on the iPhone | |
| B2 | Settings → Your data → passphrase → Restore… → file → **Replace my data** | "Your data was restored." | |
| B3 | Compare with Windows: latest weigh-ins, phases, today's diary, recipes, saved meals, routines and weekdays, supplements and their history, journal, goals, Today layout, workout labels | All the same | |

## C. Google Health with your real account

| # | Step | Expected | Result |
|---|---|---|---|
| C1 | Settings → Connect Google → your account | "Connected" | |
| C2 | Tap Sync; keep the app open | Progress lines; "Last successful sync: just now"; streams "OK" | |
| C3 | Today, Health, Sleep, Training: compare a few days with Windows / the Fitbit app | Same recovery, sleep and training values | |
| C4 | After an hour: tap Sync | Google's sign-in again (usually one tap), then syncs | |
| C5 | Connect with a **different** Google account | Refused: "different Google account…"; no data imported | |

## D. Daily use

| # | Step | Expected | Result |
|---|---|---|---|
| D1 | Today: log the morning weight | Logged; Weight page and trend updated | |
| D2 | Nutrition: scan a barcode in a shop (live camera), log it | Product from Open Food Facts; added | |
| D3 | Nutrition: search a generic food offline; log it | Works offline | |
| D4 | Apply your daily routine; tick off supplements; add water | All saved | |
| D5 | **Airplane Mode**, close and reopen Baseline; browse Health history, Progress, Reports | Opens; history readable; only Sync says it needs internet | |

## E. Backup and restore through Files

| # | Step | Expected | Result |
|---|---|---|---|
| E1 | Settings → Your data → passphrase → Back up to Files → save | File in Files; "Last backup: just now" | |
| E2 | Delete one diary entry; Restore… with a **wrong** passphrase | Refused; nothing changed | |
| E3 | Restore… with the right passphrase → confirm | The entry is back | |

## F. An update keeps real data

| # | Step | Expected | Result |
|---|---|---|---|
| F1 | After the next release is approved: open Baseline | Banner "… is installed. Restart to use it." (or Settings → App → Check for update) | |
| F2 | Restart | New version under Settings → App; weigh-ins, diary, routines, supplements, history all still there | |

## G. Your verdict

Browser storage risks (PWA_INSTALL §6) acceptable? ______  →  release **v1.0.0**: yes / no
