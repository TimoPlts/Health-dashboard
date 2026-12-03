# Calculations

Priority order: (1) provider originals → (2) published reproducible methods → (3) published alternatives → (4) clearly labelled app estimates.
Every calculation is a pure, versioned function in `src/lib/metrics/` with tests in `tests/unit/metrics.test.ts` and `tests/unit/analytics.test.ts`. The audit of 2026-11-26 is summarised in [FEATURE_AUDIT.md §3](FEATURE_AUDIT.md).
Raw data is kept, so any metric can be recalculated when a version changes. **Nothing here is medically validated by us.**

---

### HR-STATS · `hr-stats@1` — window heart-rate statistics (`heart-rate.ts → hrWindowStats`)
- **Formula:** each sample i represents `w_i = min(t_{i+1} − t_i, maxGap)` seconds (last sample: until window end). Mean = Σ bpm_i·w_i / Σ w_i. Min/max over samples in [start, end). Coverage = Σ w_i / window length.
- **Rationale:** irregular sampling (more samples during exercise) biases an unweighted mean. Capping gaps prevents off-wrist periods counting as time.
- **Inputs:** HR samples (bpm, instant). `maxGapS` default 30 s.
- **Missing data:** no samples → all values `null`, coverage 0. Gaps are never interpolated. UI warns when coverage < 80 %.
- **Units:** bpm, s. **Limitations:** the cap is a heuristic. Optical wrist HR lags and is less accurate during resistance training (grip, wrist flexion).

### HR-ZONES · Google zones (provider) and %HRmax zones (Baseline)
Baseline shows two zone systems. They answer different questions and are always labelled.
- **Google zones** (`timeInBands`, `daily-heart-rate-zones`, `time-in-heart-rate-zone`): LIGHT / MODERATE / VIGOROUS / PEAK.
  - Bounds are verified on real data: 40 / 60 / 85 % of heart-rate reserve with HRmax = 220 − age.
  - These drive Active Zone Minutes and are shown on workout pages and as daily metrics.
- **Baseline zones** (LOAD-ZONES below): Z1–Z5 by %HRmax, used for Edwards TRIMP and Zone 2.
- `timeInZones` / `zoneBoundsBpm` (Karvonen Z1–Z5) exist in `heart-rate.ts` but are **not used** by any page. `estimateMaxHrTanaka` is likewise unused; HRmax comes from HRMAX below.
- **Time:** gap-capped weights as in HR-STATS. **Units:** s / min.

### HR-RECOVERY · `workouts.ts → workoutDetail`
- HRR60 = HR(end) − HR(end + 60 s); HRR120 likewise. Each instant uses the nearest sample within ±10 s; if none → `null`.
- "End" is the end of the grouped Google exercise session(s).
- Ref: Cole et al. 1999 NEJM 341:1351.
- **Limitation:** auto-detected and Apple-Health-imported sessions end when the device or app decided the workout ended, not at the last effort. A cool-down walk inside the session lowers HRR. Treat it as indicative and compare only like with like.

### LOAD-TRIMP · `trimp-banister@1` (`training-load.ts → banisterTrimp`) · **not used**
Kept for reference only. It needs sex, which Google's profile does not provide; Baseline uses Edwards TRIMP (LOAD-EDWARDS).
- TRIMP = Σ Δt[min] · HRr · 0.64 · e^(k·HRr), HRr = (HR − HRrest)/(HRmax − HRrest) clamped to [0, 1]; k = 1.92 male, 1.67 female.
- Ref: Banister 1991; Morton, Fitz-Clarke & Banister 1990. **Missing:** gap-capped like HR-STATS; coverage returned.
- **Limitation:** heart rate under-represents resistance-training load (short sets, long rests). It is never presented as a measure of muscular fatigue.

### LOAD-EWMA · `ewma-load@1` (`ewmaLoad`)
- λ = 2/(N+1); acute N = 7, chronic N = 28; balance = chronic − acute. Ref: Williams et al. 2017 BJSM 51:209.
- **Missing:** `null` days (untracked) carry the previous EWMA and are flagged `gap`; only truly tracked rest days are 0.
- **Seeding:** both EWMAs start at the first tracked day's load. Early values are therefore weighted toward that day. After 21 tracked days the first day still carries about 24 % of EWMA₂₈'s weight, which is why ACWR is only reported after 21 tracked days.

> **STR-\* are dormant.** They need Hevy set data, which requires Hevy Pro; Hevy is out of scope ([ADR-0005](adr/0005-workouts-from-google.md)). The functions and tests are kept for a possible future import.

### STR-E1RM · `e1rm-epley@1` (`strength.ts → estimateOneRepMax`)
- 1RM = w·(1 + reps/30); reps = 1 → w. Valid for 1–12 reps, else `null`; warm-ups excluded. Alt: Brzycki w·36/(37 − reps).
- Ref: Epley 1985; Brzycki 1993; LeSuer et al. 1997 (accuracy degrades with reps). RPE/RIR adjustment is not applied in v1.

### STR-VOLUME · `volume-load@1` (`volumeLoad`)
- Volume load = Σ weight_kg × reps over non-warm-up sets. Working sets and reps are counted separately. Bodyweight sets add 0 kg but count as sets.
- Ref: Haff 2010 NSCA Coach 1(1). **Limitation:** bodyweight and assisted exercises are under-represented. Unilateral dumbbell loads are taken as logged.

### STR-MUSCLE · `muscle-sets@1` (`setsPerMuscle`)
- Primary muscle +1 set, each secondary +0.5 (configurable). **App convention** (fractional-set practice in hypertrophy research, e.g. Pelland et al. 2024), not a physiological measure.

### SLP-EFF · `sleep-efficiency@1` (`sleep-baseline.ts → sleepEfficiency`)
- SE = minutesAsleep / time in bed × 100, time in bed = Google sleep session interval. Ref: AASM definitions; Reed & Sacco 2016.
- **Missing:** either input `null` → `null`. Provider `minutesAsleep` is used, never recomputed from stages.

### SLP-STAGES · `stageMinutes`
- Σ stage segment durations, excluding `shortAwakenings` (already inside longer stages). Used for the legend; provider summary is preferred when present.

### BASE-ROLL · `baseline-rolling@1` (`rollingBaseline`, `zScore`)
- Baseline = mean & SD of the previous 28 days (current day excluded), minimum 14 valid days, else “baseline not established”. HRV is computed on ln(rMSSD) (Plews et al. 2013, Sports Med 43:773).
- Deviation = z-score. SD = 0 → `null`.

### HRMAX · `chooseHrMax` (`load.ts`)
- Order: owner override (Settings) → **220 − age** with age from Google's `users/me/profile`.
- **Why 220 − age:** verified on real data. Google's `daily-heart-rate-zones` bounds are exactly 40 / 60 / 85 % of heart-rate reserve with HRmax = 220 − age (Fox et al. 1971). Using the same HRmax keeps Baseline's zones consistent with Google's AZM zones. Tanaka (2001) 208 − 0.7·age is a documented alternative but is not used by default.
- **Limitation:** age-predicted HRmax has an SD of about 10 bpm. A measured HRmax can be set in Settings.

### LOAD-ZONES / LOAD-EDWARDS · `trimp-edwards@1` (`load.ts → zoneLoad`)
- Zones are %HRmax bands: Z1 50–60, Z2 60–70, Z3 70–80, Z4 80–90, Z5 ≥ 90 %. Edwards TRIMP = Σ minutes in Zi × i. Ref: Edwards 1993, *The Heart Rate Monitor Book*; Foster et al. 2001 JSCR 15:109.
- Inputs: all-day Fitbit heart-rate samples (3 s resolution) per civil day. Cached in `derived_daily` (`load_trimp`, `zone1..5_min`, `hr_worn_min`), recomputed after every sync.
- **Missing data:** gap-capped at 30 s per sample, as in HR-STATS. Days without samples get no row. `coverage` is stored with each value.
- **Why Edwards, not Banister:** it is sex-neutral (Google's profile has no sex field) and needs only HRmax. **Limitation:** it under-represents resistance-training load, as with any HR-based method.
- **Zone 2** = Z2 of this model (60–70 % HRmax), shown as minutes per day.
  - This is the 5-zone %HRmax convention (Edwards; Polar), not a lactate- or ventilatory-threshold Zone 2. Physiological Zone 2 (below the first lactate threshold) varies between people and is often 65–75 % HRmax in trained individuals.
  - Without a lab test, Baseline cannot locate your threshold. A measured HRmax (Settings) improves the estimate.
- **All-day load:** Z1 starts at 50 % HRmax (≈ 95 bpm for a 30-year-old), so brisk walking and stairs accrue load. That is part of Edwards' method; load is not workout-only.
- **"Cardio load" (strain) in the UI** = daily Edwards TRIMP. It is never scaled to a 0–21 range or called WHOOP strain.
  - The Today ring is **not a target**: it is full at twice your current 7-day average daily load (minimum 120). Today's value is labelled "so far" until the day is complete.

### LOAD-ACWR · `acwr-ewma@2` (`load.ts → acwr`, `trackedLoad`)
- ACWR = EWMA₇ / EWMA₂₈ of daily TRIMP (Williams et al. 2017 BJSM 51:209).
- Bands follow Gabbett 2016 BJSM 50:273: < 0.8 low, 0.8–1.3 optimal, 1.3–1.5 caution, > 1.5 high.
- Training balance = EWMA₂₈ − EWMA₇. It has the form of Coggan's training stress balance (fitness − fatigue), but with 28/7-day constants and Edwards TRIMP. It is an app convention, not TSB.
- **Tracked days (v2):**
  - The current, incomplete day is excluded: its partial load used to pull the acute EWMA down every morning. The ratio describes the state after the last complete day.
  - A day counts only with ≥ 10 h of heart-rate coverage. This is the conventional valid-day criterion for wearable data (Troiano et al. 2008 MSSE 40:181). Shorter wear would record artificially low load.
  - Other days are gaps, not zeros.
- **Calibration:** reported only after ≥ 21 tracked days in the last 28.
- **Limitation:** ACWR is a descriptive load signal. Its link with injury risk is debated (Impellizzeri et al. 2020), and Baseline does not present it as an injury predictor.

### REC-BASE · `baseline-rolling@1` via `recovery.ts → hrvBaseline / rhrBaseline`
- Window: the previous 28 days, excluding today. At least 14 values are needed; until then the status is `calibrating (have/14)`. HRV uses ln(rMSSD) (Plews et al. 2013).
- Inputs are Google's own nightly values (`daily-heart-rate-variability.averageHeartRateVariabilityMilliseconds`, `daily-resting-heart-rate`). Baseline does not recompute them.

### REC-INDEX · `recovery@2` (`recovery.ts → recoveryIndex`)
- Components, each 0–100:
  - HRV: 100·Φ((ln HRV − μ)/σ)
  - RHR: 100·Φ(−(RHR − μ)/σ)
  - Sleep: 100·min(1, asleep/need)
- Score = weighted mean with weights 0.45 / 0.30 / 0.25.
- Φ is the standard normal CDF (Abramowitz & Stegun 7.1.26), so the score is the percentile of today within your own normal range. 50 = a typical day for you.
- **Rationale for weights (app choice, not from a validation study):** HRV is the most sensitive single autonomic marker (Buchheit 2014 Front Physiol 5:73) and RHR comes second. Sleep is included because sleep loss suppresses recovery.
- **Missing data (v2):** the HRV component is required, i.e. a calibrated HRV baseline and a value for the night.
  - Without HRV the status is `calibrating (have/14)` or `missing`, with the reason.
  - RHR and sleep are optional; if one is missing, the remaining weights are renormalised and listed.
  - v1 also accepted RHR + sleep without HRV, which let sleep duration carry 45 % of a score still called "recovery".
- **Interpretation:** the score says how today compares with your own recent normal. It is not a measure of absolute fitness. A score of 50 every day is the expected average, not a problem.
- **Not** WHOOP Recovery, Bevel, Athlytic or Fitbit Daily Readiness. Those are proprietary.

### REC-READY · `readiness@1` (`trainingReadiness`)
- HRV-guided training (Kiviniemi et al. 2007; Plews et al. 2013; Javaloyes et al. 2019). The 7-day rolling mean of ln rMSSD, using at least 3 of the last 7 nights, is compared with the SWC band μ ± 0.5σ.
- Flags:
  - HRV below the band
  - RHR > μ + 1σ
  - ACWR > 1.5
- Readiness: no flags → `ready`; one flag → `caution`; two or more → `recover`. The output is categorical on purpose.
- **Method choice:** only a *decrease* below the band is a flag (Kiviniemi et al. 2007).
  - Javaloyes et al. 2019 also reduce intensity when the 7-day mean is *above* the band.
  - Baseline shows "above" but does not flag it: a rise with a normal RHR is usually benign in recreational athletes, and parasympathetic saturation is described mainly in highly trained endurance athletes (Plews et al. 2012 Eur J Appl Physiol 112:3729).

### REC-FATIGUE · `fatigue@1` (`fatigueFlags`)
Independent flags, each shown with its reason. They are never combined into a diagnosis.
- HRV below the SWC band
- RHR > baseline + 1 SD (Buchheit 2014)
- ACWR > 1.5
- 7-night sleep debt > 5 h, counted only when at least 5 of the 7 nights were tracked (app threshold; Van Dongen et al. 2003)
- Skin temperature > +1.0 °C vs Google's baseline (app threshold)
- Breathing rate > baseline + 2 SD (app threshold; Mishra et al. 2020)

### SLP-NEED · `sleep-need@1`
- Default 480 min, the midpoint of the 7–9 h recommendation (Hirshkowitz et al. 2015; Watson et al. 2015). It can be changed in Settings and is labelled an estimate.

### SLP-DEBT · `sleep-debt@1` (`sleep.ts → sleepDebt`)
- Σ max(0, need − asleep) over the last 7 nights that have data. Surplus is not banked (conservative).
- Untracked nights are skipped and the number of tracked nights is shown. The value is displayed only when at least 3 nights are tracked.

### SLP-SCORE · `sleep-score@1` (`sleepScore`)
- Components (0–100) and weights:
  - Duration (50 %): 100·min(1, asleep/need)
  - Efficiency (20 %): 0 at ≤ 70 % → 100 at ≥ 90 %
  - Deep sleep (15 %): 100 within 13–23 % of sleep, falling linearly to 0 at 0 % and 40 %
  - REM (15 %): 100 within 20–25 %, falling linearly to 0 at 0 % and 45 %
- References: norms from Ohayon et al. 2004 Sleep 27:1255; efficiency threshold from Reed & Sacco 2016.
- Stage components are used only for `STAGES` sleep. Otherwise the weights are renormalised.
- **Not** the Fitbit Sleep Score, which is not available through the API.

### SLP-SRI · `sleep-sri@2` (`sleepRegularityIndex`)
- Phillips et al. 2017 Sci Rep 7:3216: SRI = −100 + 200·P(same sleep/wake state 24 h apart), at minute resolution, over the last 14 nights.
- Windows run **noon to noon** (local noon before each wake date), so each 24 h window holds exactly one night. Only pairs of consecutive recorded nights are compared; ≥ 5 nights are needed.
  - v1 used midnight windows, so the evening of day d was compared with the start of night d+2, even when that night was not recorded.
- **Assumption:** outside recorded sleep, the wearer is awake.

### SLP-WASO · `sleep-waso@1` (`sleep-detail.ts → wakeAfterSleepOnset`)
- **Wake after sleep onset** = minutes in AWAKE stages between the first and the last non-AWAKE stage of the night. This is the standard sleep-lab measure of fragmentation (AASM scoring manual).
  - Time before falling asleep and after the final wake-up is excluded.
- **Wakings** = the number of those AWAKE segments. **Longest** = the longest one.
- Google's *short awakenings* (brief arousals inside a sleep stage) are counted separately and are not added to WASO.
- **Missing:** a night without stages → `null`, never 0.

### SLP-BEDTIME · `bedtime@1` (`sleep-detail.ts → recommendedBedtime`)
- time in bed = sleep need ÷ median sleep efficiency of the last 14 nights (needs ≥ 5 nights)
- bedtime = wake-up target − time in bed
- **Wake-up target:** your setting (Settings → Personal). Without one, your usual wake-up time is used: the median of the last 14 nights, needing ≥ 5. With neither, no recommendation is shown.
- **Why efficiency, not latency:** Google's sleep session runs from getting into bed to getting up, so falling-asleep time and night-time wakings are inside "time in bed" and already reflected in efficiency.
- With fewer than 5 nights the result is the bare minimum (need only), labelled "minimum".
- **Limitation:** sleep need is an estimate (SLP-NEED). The recommendation inherits that uncertainty.

### SLP-COMPARE · night comparison (`analytics/sleep-detail.ts`)
- This night vs the previous night vs the mean of the nights recorded in the last 14 days, for score, asleep, efficiency, deep, REM, WASO, wakings, bedtime and wake-up time.
- Means use only nights with that value.
- Overnight graphs:
  - heart rate: 1-minute means of the 3-second samples
  - HRV: 5-minute rMSSD samples, as recorded
  - SpO₂: per-minute samples, as recorded
  - All series cover the main sleep session, with gaps left as gaps.
- Naps (non-main sessions) are listed separately and never change the night's score, need or debt.

### SLP-MID · `sleep-midpoint-sd@1` (`midpointVariability`)
- Circular standard deviation of sleep midpoints in local time, in minutes. Needs ≥ 5 nights.

### WORKOUTS · `workouts@1` (`src/server/analytics/workouts.ts`)
- Source: Google `exercise` sessions, from all sources, with provenance kept. Verified on real data: Hevy writes each workout to Apple Health, which Google imports as `HEALTH_KIT` / `com.hevyapp.hevy`. These carry the type (`STRENGTH_TRAINING`), a generic name, an active duration and Hevy's calorie estimate. **No exercises, sets, reps or weights**, and none are fabricated. Hevy sometimes writes a workout twice, and the Fitbit Air may detect it too.
- Grouping: sessions are merged when they have the same `exerciseType` and overlap ≥ 50 % of the shorter one.
  - Primary session: the Fitbit-recorded one, else the longest.
  - Analysis window: the union of the grouped intervals.
  - Calories: from the primary session, else the first session that has them, with the source named.
- Heart-rate metrics in the window: HR-STATS (avg/min/max, coverage), LOAD-EDWARDS (TRIMP, %HRmax zones), Google's zones (`timeInBands`), and HR recovery (drop at +60 s and +120 s, requiring samples within ±10 s).
- Sessions shorter than 60 s are listed but not analysed.
- **Exclusions** live in `exercise_exclusions` and never modify provider rows. Excluded workouts are left out of workout counts, totals and comparisons. All-day load (`load_trimp`) is heart-rate based and therefore unaffected.

### ENERGY · provider values only
- **Total energy** = Google's `total-calories` daily roll-up (BMR + activity), and **active energy** = Σ reconciled `active-energy-burned`. Both are Google estimates from heart rate, movement and profile data, and are labelled "est.".
- Baseline computes no expenditure of its own and does not add BMR: `basal-energy-burned` is empty for this account. Intake comes only from your food diary (NUTRITION).
- **Energy per heart-rate zone** = Google's `calories-in-heart-rate-zone` roll-up.
- Wrist-worn energy estimates have large individual errors (median absolute error often 20–40 %; Shcherbina et al. 2017 J Pers Med 7:3). Use them for trends, not exact energy balance.

### INTERVAL-SUM · `interval-sum@2` (`analytics/series.ts → intervalSumSeries, intervalVariantSeries`; timeline)
- **Rule:** daily totals of interval streams (steps, distance, active energy, floors, zone minutes, active minutes) use **one source per day**: the reconciled stream if present, otherwise the source with the largest total.
- **Why @1 changed:** @1 summed every source. That was correct while sync stores only the reconciled stream (ADR-0004), but it would double count a second source (a re-import, older rows, a phone next to a band). 0.8.1 validation found this; no real data was affected.
- The daily timeline uses the same rule (the source with the most rows if none is reconciled).
- **Tests:** `validation.test.ts → duplicate measurements`.

### NIGHT-ATTRIBUTED SAMPLES · `nightSampleSeries`, `dailyAttrSeries`
- Overnight samples (breathing rate by sleep stage) are attributed to the **wake date** of the main sleep session that contains them. Grouping by civil day would split a night at midnight.
  - Verified on real data: all HRV and breathing-rate samples, and more than 99 % of SpO₂ samples, fall inside a sleep session.
- **SpO₂ low end** = Google's `lowerBoundPercentage` reported with the nightly average. Baseline does not take the minimum of single samples, which motion artefacts can dominate.

### WORKOUT-LABELS · `workout_annotations` (`analytics/workouts.ts`, `lib/metrics/workout-labels.ts`)
- **What you can set:** a name, a category (push, pull, legs, upper, full body, cardio, rest) and an effort rating (1–10, perceived exertion).
- **Storage:** stored in Baseline only, for every session of a grouped workout, so a label survives when another duplicate session arrives. Provider rows are never changed.
- **Similar workouts:** the same category when labelled, otherwise the same exercise type without a different label. The last 6 months, excluding excluded and too-short workouts.
  - The average row needs ≥ 2 similar workouts.
- **Cardio classification:** a category label wins. Without one, aerobic exercise types count as cardio (running, walking, cycling, swimming, rowing, elliptical, HIIT, hiking, stairs, …; see `CARDIO_TYPE`).
- **Effort** is subjective and is shown next to heart-rate load. It is never mixed into it.

### CARDIO-WEEK · weekly cardio (`analytics/cardio.ts`, `lib/metrics/periods.ts`)
- **Weeks:** ISO weeks (Monday–Sunday).
  - Weekly totals are sums of the days with data (Zone 2 and Z1–Z5 minutes, Active Zone Minutes by zone, cardio load, cardio sessions and minutes).
  - Resting heart rate is the mean of the days with data.
  - A week with no heart rate and no workouts is **missing** (null), not zero.
- **Current week:** shown as "so far", including today. Comparisons with the week before and the 4-week average use **complete weeks only**.
- **Targets:**
  - Your goals (Zone 2 per week, AZM per week, cardio sessions per week) are shown only when set.
  - Without an AZM goal, the ring shows the **WHO 2020 guideline** of 150 min/week of moderate activity as a reference, labelled "WHO guideline" (Bull et al. 2020 BJSM 54:1451). Active Zone Minutes count vigorous minutes double, as the WHO equivalence allows.
- **Zones:**
  - Baseline's Z2 is 60–70 % HRmax, an approximation of the aerobic zone. **Physiological Zone 2** (below the first lactate or ventilatory threshold) needs a test, and the page says so.
  - Google's zones (heart-rate reserve) are shown separately as AZM by zone.
- **Load ratio** is shown with its limitation: it describes change in load. It is not an injury prediction and not a safe-training target (LOAD-ACWR).

### GOALS · `goals@1` (`lib/metrics/goals.ts`, `analytics/goals.ts`)
- **Goals:** all optional; nothing is assumed.
  - Daily: steps, active minutes, sleep, in bed by, wake-up time.
  - Weekly (ISO weeks): Active Zone Minutes, Zone 2 minutes, cardio sessions.
- **Status:**
  - **met** as soon as the target is reached
  - **missed** only when the day or week is complete and the target was not reached
  - **in progress** for the running day or week
  - **no data** when nothing was recorded; never counted as missed
- **Clock goals:** *in bed by* is met up to 15 min after the target. *Wake-up* is met within ±30 min of the target. Both are evaluated on the night that ends that morning; times are compared across midnight.
- **Completion rate** = met ÷ (met + missed) over the last 28 days or 8 weeks. Periods without data are left out.
- **Limitation:** sleep and bedtime use Google's sleep session times, not when you tried to fall asleep.

### JOURNAL · `journal@1` (`lib/metrics/journal.ts`, `server/journal.ts`)
- **Habits:** defined by you, as yes/no (stored 1/0), an amount with a unit, or a 1–5 scale.
  - Eight suggested habits are created once and can be edited or removed: caffeine, supplements, creatine, stress, late meal, alcohol, stretching, fatigue.
- **No entry means not logged**, which is never read as "no" or zero. Clearing a habit removes the entry.
- **Removing a habit:** archiving keeps its history (it can be restored); deleting removes the habit and all its entries.
- No associations are computed in this milestone (Milestone C adds safeguarded associations).

### TODAY-LAYOUT (`lib/today-layout.ts`)
- **Cards:** recovery/sleep/load, goals, last night, favourite metrics (up to 8), vitals, activity, journal, workouts. Each can be reordered or hidden.
- **Saved layouts:** unknown ids are dropped. Cards added in later versions are appended at the end, so your order is never shuffled. Reset deletes the saved layout.

### WEIGHT · `weight-trend@2`, `weight-stats@1` (`lib/metrics/weight.ts`, `lib/metrics/weight-tracker.ts`, `server/weight.ts`, `analytics/weight.ts`)
- **Sources:**
  - Google weight records (synced with the other streams; read-only in Baseline).
  - Manual entries, stored as observations with Baseline's own source (`provider: baseline`, `MANUAL`), with an optional note (≤ 200 characters) in `attrs`. Never sent to Google, never touched by sync. Editable and deletable; Google entries are not (they would return with the next sync).
- **Duplicates:**
  - An extra entry within **30 min and 0.1 kg** of any existing entry is refused.
  - The quick **morning log** keeps one designated weigh-in per day (`weight_day_choice`): logging the same day again corrects that manual entry; a value matching a scale reading already synced from Google (30 min / 0.1 kg) designates that reading instead of adding a copy. Other weigh-ins of the day are never deleted. Earlier days are stamped 07:00 local.
- **Daily weight (changed in @2)** = ONE weigh-in per day:
  1. the designated morning weigh-in (if it still exists);
  2. else the first weigh-in between **03:00 and 12:00** local time;
  3. else the first weigh-in of the day.
  - **Why:** @1 averaged every weigh-in of a day. Weight rises by about 1–2 kg over a day with food and fluid, so an occasional evening weigh-in pulled single days up and added noise that the trend then carried for weeks. A consistent morning measurement is the standard recommendation for self-weighing. **Regression:** with one weigh-in per day @2 equals @1 exactly (unit test).
  - Missing days are missing: never zero, never filled.
- **Trend (estimate):** unchanged smoothing — moves 10 % toward each new daily weight per day (Walker, *The Hacker's Diet*), time-aware: trend_i = trend_{i−1} + (1 − 0.9^Δdays)(w_i − trend_{i−1}); seeded with the first weigh-in; held between weigh-ins, never interpolated. Computed over the whole history so its value does not depend on the range being viewed. Chart: the trend line is drawn between weigh-in days and broken across gaps of more than 7 days.
- **7-day average** = mean of the daily weights in the last 7 days (today included); needs ≥ 3 weigh-ins.
- **Week-over-week change** = 7-day average vs the 7 days before it (equal, adjacent periods), each with ≥ 3 weigh-ins; kg and % of the previous week's average. Otherwise "not comparable yet".
- **30-day change** = trend now − trend 30 days earlier (≥ 4 weigh-ins in 45 days and ≥ 30 days of history), as in @1.
- **Lowest / highest** = extremes of the daily weights in the selected range (7 days … all time).
- **Starting weight** = first daily weight ever; **total change** = trend now − starting weight.
- **Consistency** = days with a weigh-in in the last 30; streak = consecutive days, not broken by today until the day is over.
- **Goal:** remaining = goal − trend; progress = (trend − start) ÷ (goal − start), start = the phase's starting weight (or the first weigh-in when the goal is the global one). A projection (weeks at the 30-day trend rate, or at the phase's observed rate) appears only when that rate moves toward the goal, and is labelled a projection, not a prediction.
- **Phases** (`weight_phases`): cutting / maintaining / bulking with a name, start date, starting weight, optional end date, goal and target rate. No overlaps; starting a new phase ends an open earlier one the day before. Ended phases stay in history.
  - **Observed rate** = least-squares slope of the daily weights inside the phase × 7 (kg/week); needs ≥ 5 weigh-ins spanning ≥ 14 days. Robust to irregular weigh-ins; no gap filling.
  - The target rate is the owner's and is shown only for comparison. Baseline prescribes no rate, deficit or calorie target.
- **Interpretation:** measured weight, trend estimate and projections are labelled separately. A day-to-day difference is water, food and salt, not fat gained or lost; Baseline never labels it as such.
- **Limitation:** scale accuracy, clothing and timing still add noise; designating the true morning weigh-in for days with several readings gives the steadiest trend.

### ENERGY-BALANCE · `energy-balance@2` (`lib/nutrition/diary.ts → energyBalanceDays`) · replaces `energy-balance@1`
- **Per day:** balance = logged intake − Google's total-energy estimate (ENERGY). A day counts only when **all** of these hold:
  - you marked the diary **complete**;
  - the day is over (today never counts);
  - every eaten entry has calories;
  - an expenditure value exists.
- **Period mean:** the mean over the qualifying days.
  - Needs **≥ 4** qualifying days. The Nutrition page uses the selected range and the last 7 finished days; Body & energy uses the last 14 finished days. Below 4 it shows the count, not a number.
- **Why changed from @1:** @1 had no intake source and asked for 7 of 14 days. With Baseline's own diary, "logged" and "complete" are separate facts. Counting an unfinished day would turn missing food into a fake deficit.
- **Limitations:**
  - Wrist expenditure estimates often err by 20–40 % per person (ENERGY).
  - Label values are allowed a tolerance (EU 1169/2011 guidance) and portions are estimated.
  - The figure is a rough direction, never a prescription. Daily weight changes are not interpreted as fat (WEIGHT).
- The old `energy-balance@1` function is kept (tested) but no page uses it.

### NUTRITION · `nutrition@1` (`lib/nutrition/nutrients.ts`)
- **Values:**
  - Energy (kcal), protein, carbohydrate, fat, saturated fat, sugars, fibre and salt, per 100 g or 100 ml as printed on the label, or per serving for quick entries and recipes without a finished weight.
  - A value the label or provider does not give is `null`. It is never 0.
- **kJ-only labels:** kcal = kJ ÷ 4.184 (EU Regulation 1169/2011, Annex XIV). The food is marked "kcal from kJ".
- **Salt** is taken as given. Sodium is not converted (OFF already gives salt).
- **Sums:**
  - A day or meal total adds the known values and counts the entries without a value per nutrient (`missing`).
  - The UI shows that count ("+?", "1 entry has no calories: the total is incomplete") instead of silently under-counting.
- **Macro split:** energy shares from protein, carbohydrate and fat with Atwater general factors 4 / 4 / 9 kcal per g (FAO 2003, *Food energy: methods of analysis and conversion factors*). It is shown only when all three are known.
- **Plausibility warnings** (`nutrientProblems`). These are warnings only; values are never changed:
  - each value within 0 … 100 g (energy ≤ 900 kcal) per 100 g;
  - saturated fat ≤ fat + 0.5 g, and sugars ≤ carbohydrate + 0.5 g (label rounding);
  - protein + carbohydrate + fat + fibre + salt ≤ 105 g;
  - stated energy within 15 % + 20 kcal of the Atwater energy (4P + 4C + 9F + 2 fibre). Labels may use other factors (polyols, alcohol, organic acids), so this is only a warning.
- **Limitations:** Atwater general factors are approximations. Label values carry legal tolerances. OFF data is volunteer-entered.

### DIARY · `diary@1` (`lib/nutrition/diary.ts`, `server/food/diary.ts`)
- **Snapshot:** an entry stores the food's values per basis unit at the moment you log it, plus quantity and unit.
  - Nutrients = values × amount ÷ 100 (or × servings).
  - Editing, correcting, refreshing or deleting the food never changes logged entries. Editing an entry's amount rescales its own snapshot.
- **Units:**
  - grams for per-100 g foods, millilitres for per-100 ml foods, or a serving defined in g / ml;
  - g and ml are **not** converted into each other, because density is unknown.
- **Every entry counts (rc.8):**
  - Every entry you add counts for the day it is on, including a future day: manual, quick, scanned, recipe, saved meal,
    copy and routine. There is no eaten/planned choice and no time of day.
  - History, averages, the calendar and energy balance only use days up to today, so food on a future day never enters
    them early.
- **Planned with an earlier version (before rc.8):**
  - Kept as they were (no migration rewrites them), marked "planned earlier, not counted", and never counted.
  - You count one (it then counts for its day) or delete it; nothing happens to them otherwise. A copy of one is a new
    entry and counts where it lands. The Nutrition page lists the days that still have them.
- **Complete day:** your explicit mark that the day's log is complete. Only complete days feed averages, adherence and energy balance.

### RECIPE · `recipe@1` (`lib/nutrition/diary.ts → computeRecipe`)
- **Total** = sum of the ingredient amounts × their values, with each ingredient weighed **as its label describes it** (usually raw or dry).
- **Per serving** = total ÷ servings.
- **Per 100 g of the finished dish** = total ÷ finished (cooked) weight × 100. It is available only when you weigh the dish after cooking.
- **Cooking is assumed to change only water, not energy or macros.** No retention factors are applied: they depend on method and time, and labels do not give them. This is stated in the editor.
- **Missing values:** a nutrient missing on **any** ingredient makes that nutrient unknown for the whole recipe. A partial sum would understate it without saying so.
- **Saved meals** are not combined: logging one adds each food as its own entry (amounts × factor).
- **Snapshots:** recipe ingredients keep a snapshot. Opening a recipe shows the current values of ingredients that still exist; saving recomputes from them. Logged recipe entries keep their own snapshot (DIARY).

### NUTRITION-STATS · `nutrition-stats@1` (`lib/nutrition/diary.ts`, `analytics/nutrition.ts`)
- **Averages:**
  - Mean per **complete** day with a value for that nutrient. A day whose entries lack the nutrient is left out of that nutrient's mean.
  - Unlogged days are missing, never 0.
- **Adherence:**
  - Share of complete days within ±10 % of your calorie target, and share of complete days reaching your protein target.
  - Shown only when you set the target. Baseline never sets or suggests targets.
- **Ranges:** 7 / 30 / 90 days, 6 months (182 d), 1 year (365 d), all. The calorie chart marks complete days (solid), logged-but-not-complete days (hatched) and unlogged days (no bar).
- **Weight:** the trend and observed rate come from WEIGHT (`weight-trend@2`, `observedRate`). They are shown in their **own chart** (no dual axis), with the phase and its optional target rate for comparison. Nothing is prescribed.

### FOOD-LOOKUP · `food-lookup@1`, `off-normalise@1` (`server/food/library.ts`, `lib/nutrition/off.ts`, `lib/nutrition/barcode.ts`)
- **Order:**
  1. your library;
  2. the cached provider record (found: 30 days; not found: 1 day);
  3. Open Food Facts (≤ 10 reads/min, 8 s timeout, no automatic retry);
  4. you enter the product.
  - When the provider is unreachable, an expired cached record is used and marked "offline copy".
- **Barcodes:**
  - The GS1 check digit is verified.
  - UPC-A and UPC-E become 13 digits with a leading 0.
  - In-store codes (EAN-13 prefix 20–29; EAN-8 prefix 0 or 2) are never sent to a provider. You link their 7-digit item part to a food.
  - An optional "weight in grams" flag reads the 5 digits after the item.
- **Provider data:** cleaned before storage:
  - text without control or bidi characters, capped;
  - numbers finite and within range, otherwise dropped to null;
  - images only from the OFF image host.
  - A record with neither a name nor any value counts as not found.
- **Corrections** are stored on your library copy with the list of changed fields. A provider refresh changes only uncorrected fields, and "Reset" restores the provider values. The provider record in the cache is never modified.

### REFERENCE-FOODS · `reference-foods@1` (`lib/nutrition/reference.ts`, `scripts/food-reference/build.ts`)
- **Source:** ANSES-CIQUAL 2025 (Licence Ouverte 2.0), 359 curated foods. Details and update procedure: [FOOD_REFERENCE](FOOD_REFERENCE.md).
- **Inputs:** CIQUAL constituents 328 (energy, EU 1169/2011, kcal), 25000 protein, 31000 carbohydrate, 40000 fat, 40302 saturated fat, 32000 sugars, 34100 fibre, 10004 salt; micronutrients for display only.
- **Values:** copied unchanged, per 100 g of edible portion. "-" (not analysed) → `null` (unknown). "traces" and "< x" → 0 with the marker kept for display.
- **Missing data:** unknown values stay unknown in totals (counted as missing, as for every food). No serving sizes are invented.
- **Limitations:** French composition data (close to Belgian and Dutch foods, not identical); averages, not a specific brand; drinks are per 100 g.

### FOOD-SEARCH · `food-search@1` (`lib/nutrition/search.ts`, `server/food/search.ts`)
- **Scope:** your foods, saved products, recipes, saved meals, generic foods and products seen before, all local. Open Food Facts only on request.
- **Normalisation:** lower case, accents and punctuation removed; articles and linking words (de, het, du, la, the, of …) ignored when the query has other words.
- **Per query word** (every word must match): exact word 10 · prefix 7 · contained (≥ 3 letters) 4 · one typo (≥ 4 letters; two for ≥ 8; optimal string alignment distance) 3. Name ×1, alias ×0.9, brand ×0.8.
- **Bonuses:** query = name +15, = an alias +8, name starts with it +6, brand typed +4, favourite +4, usage 3·ln(1 + times logged in 90 days) (max 10), logged ≤ 7 days ago +3 (≤ 30 days +1.5); kind: yours/recipes/meals +2, saved products +1, generic 0, seen-before products −1; −0.02 per character of the name.
- **Duplicates:** same normalised name and brand → shown once (the higher-ranked one).
- **Amounts:** last = the amount of the most recent entry; usual = the amount (quantity, unit, serving) used most often in 90 days, ties to the most recent.
- **Missing data:** a food without usage simply gets no usage bonus. Personalisation uses only the local diary.
- **Limitations:** no stemming or synonyms beyond the aliases; very short queries (1–2 letters) match by prefix only.

### ROUTINES · `routines@1` (`lib/nutrition/routines.ts`, `server/food/routines.ts`)
- **Model:** a named list of diary-like items (meal, value snapshot, amount, unit) plus supplements, and optional weekdays (each weekday belongs to at most one routine).
- **Totals:** sum of the items' snapshots (`nutrition@1` sum rules, missing counted).
- **Apply:** the food is added to that day and counts (rc.8; before, planned by default). A day with food → you choose append, replace entries planned with an earlier version (counted entries never touched) or cancel. The same routine on the same day again → refused unless confirmed (an application counts while one of its entries is still on that day or one of its supplement plans remains). Never marks a day complete. Supplements become planned for that day, never taken. Each application is recorded and can be undone (removes what it added, restores planned entries it replaced).
- **Independence:** editing a routine never changes logged days (entries are snapshots); editing an applied entry never changes the routine.
- **Missing data:** quick entries without macros stay without macros; totals report them as missing.

### SUPPLEMENTS · `supplements@1` (`lib/supplements.ts`, `server/supplements.ts`)
- **Scheduled on a date:** its weekday is in the supplement's schedule (from the day it was created, while not stopped), or an applied routine planned it.
- **State:** planned (no record), taken (with the actual dose), skipped. Unscheduled records are kept and listed as extra.
- **Adherence:** taken ÷ scheduled over days that have passed; today counts once recorded. Descriptive only; no advice or health conclusion is drawn.
- **Journal habit:** the default "Supplements" yes/no habit is filled automatically for days with something scheduled: 1 = all taken, 0 = all recorded and at least one skipped, not logged while any is still planned. No double entry.
- **Nutrients:** optional per dose; counted in intake only for taken records of supplements with "count in my daily intake" on, scaled by actual ÷ planned dose when the unit is the same. Off by default to avoid double counting a product that is also in the food diary. Unknown values stay unknown.

### REPORTS · `report@1` (`analytics/reports.ts`)
- **Periods:** ISO weeks or calendar months.
  - Current period: **complete days only** (today and future days excluded). It is marked "in progress" with n of N days.
  - Previous period: the one before.
  - Your normal: mean ± SD of the 28 days before the period (≥ 14 values); "baseline n/14" until then.
- **Metric rows:**
  - Every row is the **average per day with data**, so partial periods compare fairly. Daily totals also show the period total and the day count.
  - Sleep debt and SRI are taken at the last complete day.
- **Workouts:** count, time and cardio sessions (non-excluded).
- **Goals:** completion within the period (GOALS rules). Weekly goals count complete weeks that start in the period.
- **Text:** fixed wording only, no generated text.

### ASSOCIATIONS · `assoc@1` (`lib/metrics/associations.ts`, `analytics/associations.ts`)
- **Pairing:** habit on day D vs the **next morning's** HRV, resting HR, time asleep, sleep efficiency and recovery, over the last 120 days. Days without a log or without the outcome are left out (unlogged ≠ no).
- **Yes/no habits:** mean after "yes" − mean after "no", with a Welch 95 % interval (t quantile by Cornish–Fisher expansion). Needs **≥ 8 days in each group**.
- **Amounts and 1–5 scales:** Spearman rank correlation, 95 % interval via Fisher z with SE = 1.06/√(n − 3) (Fieller, Hartley & Pearson 1957). Needs **≥ 20 days**. No variation → not computed.
- **Display:**
  - Below the minimums, only progress is shown.
  - Results whose interval excludes 0 are listed first; the rest are behind "Show all".
  - The number of comparisons and the expected chance findings (about 1 in 20) are stated.
- **Wording:** "associated with", never "caused".
- **Limitations:** confounding (training, illness, weekdays) is not adjusted for. Exploratory only.

### RANGE · `personal-range@1` (`lib/metrics/personal-range.ts`, `analytics/monitor.ts`) — health monitor
- **Inputs:** the provider's daily values (resting HR, HRV, sleeping HR, breathing rate, SpO₂, skin temperature, …) exactly as Google reports them. Baseline recomputes none of them.
- **Window:** the 28 days **before** the latest value (the value never shapes its own range). At least **14 days with data**, otherwise "calibrating n/14". Same rule as BASE-ROLL / REC-BASE.
- **Range:** mean ± 1 SD (sample SD). Metrics flagged `logScale` (HRV, HRV in deep sleep) use ln(x) and are converted back: range = exp(μ ± σ), typical = geometric mean (Plews et al. 2013, Sports Med 43:773). The metric detail pages draw the same band.
- **Deviation:** z = (x − μ) / σ on the same scale, plus the plain difference from the typical value. Position: within (|z| ≤ 1), above / below (1 < |z| ≤ 2), well above / well below (|z| > 2). σ = 0 → no position.
- **Completeness:** days with a value out of the last 28 (missing days are never filled; a real 0 counts as data).
- **Not a diagnosis:** about 32 % of days fall outside ±1 SD by chance for normally distributed values. No medical reference ranges, no risk scores, no red/green colouring. Skin temperature is already relative to Fitbit's own baseline; its range shows how much it usually varies. VO₂ max is updated rarely, so it gets no daily range.

### CALENDAR · `calendar@1` (`lib/metrics/calendar.ts`, `analytics/calendar.ts`)
- Monday-first month grid. Each day reuses existing values: recovery@2 and readiness@1 (only when calibrated), sleep-score@1 and minutes asleep (night attributed to the wake date), Edwards TRIMP, steps, active minutes.
- **Missing vs zero:** a day without a value is a hollow dashed cell; a recorded 0 is a filled, labelled cell. Future days carry no values. Today's totals are "so far".
- **Shading:** recovery and sleep score are shaded across the month's own lowest → highest value (the legend prints both); steps and load from 0 to the month maximum (or the step goal if higher). Shading is relative, never a judgement.
- **Rest day:** a complete day with heart-rate data and no counted workout (excluded and < 60 s workouts do not count). Days without heart rate are unknown, not rest.
- **Goals met:** the daily goals you set (steps, active minutes, sleep, bedtime, wake), evaluated as in GOALS; days without data are not counted.

### TIMELINE · `timeline@1` (`lib/metrics/timeline.ts`, `analytics/timeline.ts`)
- **Day:** local midnight to the next local midnight in the home time zone (`civilDayBounds`): 23 h or 25 h on DST days; hour ticks come from the zone's real offsets (a 25 h day shows 02:00 twice; times then carry the zone abbreviation).
- **Resolution:** the database keeps every raw sample. The page receives one-minute summaries: mean / min / max / n of heart rate, covered seconds and seconds per %HRmax zone. Each sample counts until the next one, capped at 30 s (HR-STATS rule), split across minute boundaries.
- **No interpolation:** the heart-rate line breaks wherever no sample exists for more than 5 minutes; a minute without samples is null.
- **Intervals:** steps and Active Zone Minutes are spread over minutes in proportion to overlap (totals preserved). Intensity = Google's AZM zone (fat burn 1, cardio 2, peak 3).
- **Inspecting an interval:** HR average weighted by sample count, min/max, worn minutes, minutes per zone, steps, AZM, sleep minutes per stage and overlapping workouts. Journal entries are per day and have no time.

### PLAN · `training-plan@1` (`lib/metrics/training-plan.ts`, `analytics/planner.ts`)
- **Plan:** a weekly split (Mon–Sun: train with optional name and category, rest, or unplanned) plus per-date overrides, stored in `settings` (no provider data, no migration). Changing the split applies from today; earlier splits are kept with the date they applied until, so past adherence never changes.
- **Matching (`matchesPlan`):** no planned category → any workout. A labelled workout must have the planned category. An unlabelled workout matches by kind: a cardio-type session fulfils a planned Cardio day, any other session a planned strength day. Excluded and < 60 s workouts never count.
- **Day status:** done, trained (different category), not recorded (complete planned day without a workout), rested, trained on a rest day, extra (unplanned day with a workout), upcoming. Today is never "not recorded".
- **Adherence** = (done + different) ÷ planned training days that are complete or already done, per ISO week and over 12 weeks. **Consistent weeks** = complete weeks in a row (newest first) with no planned session missed; weeks without planned training are skipped.
- **Similar workouts:** grouped by your category, unlabelled ones by Google exercise type; the last 6 per group with duration, average HR (HR-STATS), Edwards TRIMP and your effort.
- **Never prescriptive:** no recommendations and no use of recovery or readiness scores.

### Aggregation rules (all metric pages)
- Weekly, monthly and period values are the **mean of the days that have data**. For additive metrics (steps, energy, minutes) that is the mean daily total. Missing days are never counted as 0. The number of days with data is shown next to every average.
- **Incomplete day:** for daily totals (`agg: sum`: steps, energy, minutes, load, sedentary time) the current day is shown as "so far" but left out of averages, min/max, comparisons and baselines. The change vs baseline is hidden for it.
- Period comparison: the selected range vs the previous range of equal length.
- Metric baseline: the mean ± SD of the 28 days before the selected end date, shown once 14 values exist.
