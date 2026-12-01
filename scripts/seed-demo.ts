/**
 * Seeds ./data/demo.db with FICTIONAL data for UI development, screenshots and E2E tests. Never touches the real DB.
 * The app shows a permanent "DEMO MODE" banner when DEMO_MODE=1. Covers every Google stream Baseline uses, 60 days,
 * so baselines, recovery and ACWR are calibrated, plus the last 2 days with a deliberately poor night.
 *   npm run db:seed-demo
 *
 * Stress databases for performance measurements (docs/PERFORMANCE.md), also FICTIONAL:
 *   SEED_STRESS=1 SEED_DAYS=365 SEED_HR_STEP_S=3 SEED_FILE=<path outside the repo> npm run db:seed-demo
 * Stress mode extends the journal, weigh-ins and nutrition diary to the whole span and adds a large food library.
 * Without these variables the demo database is generated exactly as before.
 */
import { rmSync } from "node:fs";
import { openDatabase } from "../src/server/db/client";
import { emptyBatch, type SourceDescriptor, type NormalizedBatch } from "../src/server/providers/google/normalize";
import { writeBatch } from "../src/server/store";
import { civilDayBounds } from "../src/lib/time";
import { ensureDefaultHabits, listHabits, setEntry } from "../src/server/journal";
import { EMPTY_GOALS, getSettings, setSetting } from "../src/server/settings";
import { createPhase, logMorningWeight } from "../src/server/weight";
import { computeDerived } from "../src/server/analytics/derive";
import { dateRange } from "../src/server/analytics/series";
import { createCustomFood, saveProduct, setFavourite } from "../src/server/food/library";
import { addWater, logFood, logQuick, saveRecipe, setDayComplete } from "../src/server/food/diary";
import { DEMO_CODES, DEMO_PRODUCTS } from "../src/server/food/demo-provider";
import { EMPTY_NUTRIENTS } from "../src/lib/nutrition/nutrients";
import { DEFAULT_MEALS } from "../src/lib/nutrition/settings";
import { createSupplement, recordSupplement } from "../src/server/supplements";
import { routineFromDay, updateRoutine } from "../src/server/food/routines";

const STRESS = process.env.SEED_STRESS === "1";
const FILE = process.env.SEED_FILE || "./data/demo.db";
for (const f of [FILE, `${FILE}-wal`, `${FILE}-shm`]) rmSync(f, { force: true });
const db = openDatabase(FILE);

let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());

const band: SourceDescriptor = { provider: "google", platform: "FITBIT", recordingMethod: "PASSIVELY_MEASURED", deviceName: "Demo band (fictional)" };
const rec: SourceDescriptor = { provider: "google", platform: "RECONCILED" };
const rollup: SourceDescriptor = { provider: "google", platform: "ROLLUP" };
const hk: SourceDescriptor = { provider: "google", platform: "HEALTH_KIT", recordingMethod: "UNKNOWN", appPackage: "com.hevyapp.hevy" };
const TZ = "Europe/Brussels", OFF = 3600, AGE = 32, HRMAX = 220 - AGE, DAYS = Number(process.env.SEED_DAYS) || 60;
const HR_STEP_MS = (Number(process.env.SEED_HR_STEP_S) || 15) * 1000;
/** Day-of-cycle 0..6, identical to the original `(o + 60) % 7` for o ≥ −60 and still correct further back. */
const cyc = (o: number) => (((o + 60) % 7) + 7) % 7;
setSetting(db, "profileAge", AGE);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const dayStr = (o: number) => new Date(Date.parse(`${today}T00:00:00Z`) + o * 86_400_000).toISOString().slice(0, 10);
const now = Date.now();

for (let o = -(DAYS - 1); o <= 0; o++) {
  const date = dayStr(o);
  const [d0] = civilDayBounds(date, TZ);
  const b: NormalizedBatch = emptyBatch();
  const poor = o === 0; // last night short and restless
  const trainingDay = cyc(o) === 1 || cyc(o) === 3 || cyc(o) === 5;
  const fitness = (o + DAYS) / DAYS; // slow improvement over the period

  // ---- Sleep (ends this morning) ----
  const bed = d0 - (poor ? 10 : 55) * 60_000 + gauss() * 22 * 60_000;
  const wake = d0 + (poor ? 6.1 : 7.05) * 3_600_000 + gauss() * 18 * 60_000;
  const stages: { startMs: number; endMs: number; stage: string; isShortAwakening: boolean }[] = [];
  let t = bed;
  const push = (stage: string, min: number) => { const e = Math.min(wake, t + min * 60_000); if (e > t) stages.push({ startMs: t, endMs: e, stage, isShortAwakening: false }); t = e; };
  push("AWAKE", 6 + rnd() * 10);
  while (t < wake) {
    push("LIGHT", 18 + rnd() * 22); push("DEEP", t - bed < 4 * 3.6e6 ? (poor ? 8 : 16) + rnd() * 22 : 4 + rnd() * 6);
    push("LIGHT", 10 + rnd() * 14); push("REM", t - bed > 3 * 3.6e6 ? 18 + rnd() * 18 : 8 + rnd() * 8);
    if (rnd() < (poor ? 0.8 : 0.4)) push("AWAKE", 1 + rnd() * (poor ? 12 : 4));
  }
  const asleep = stages.filter((s) => s.stage !== "AWAKE").reduce((a, s) => a + (s.endMs - s.startMs) / 60_000, 0);
  const awake = stages.filter((s) => s.stage === "AWAKE").reduce((a, s) => a + (s.endMs - s.startMs) / 60_000, 0);
  b.sleep.push({
    source: rec, id: `demo-sleep-${date}`, startMs: bed, endMs: wake, startOffsetS: OFF, endOffsetS: OFF, sleepType: "STAGES", isMain: true, isNap: false,
    stagesStatus: "SUCCEEDED", updatedAt: wake, stages,
    summary: { minutesAsleep: String(Math.round(asleep)), minutesAwake: String(Math.round(awake)), minutesToFallAsleep: String(Math.round((stages[0]!.endMs - stages[0]!.startMs) / 60_000)), minutesInSleepPeriod: String(Math.round((wake - bed) / 60_000)) },
  });

  // Overnight samples (fictional): HRV every 5 min, SpO2 every minute.
  for (let tt = bed + 10 * 60_000; tt < wake; tt += 5 * 60_000) b.obs.push({ source: band, dataType: "heart-rate-variability", startMs: tt, endMs: tt, variant: "", utcOffsetS: OFF, value: Math.max(15, (poor ? 38 : 52) + gauss() * 9), unit: "ms" });
  for (let tt = bed + 5 * 60_000; tt < wake; tt += 60_000) b.obs.push({ source: band, dataType: "oxygen-saturation", startMs: tt, endMs: tt, variant: "", utcOffsetS: OFF, value: Math.min(100, 95.8 + gauss() * 0.9), unit: "%" });
  if (o === -2) {
    const ns = d0 + 14.5 * 3.6e6, ne = ns + 32 * 60_000;
    b.sleep.push({ source: rec, id: `demo-nap-${date}`, startMs: ns, endMs: ne, startOffsetS: OFF, endOffsetS: OFF, sleepType: "CLASSIC", isMain: false, isNap: true,
      stagesStatus: "SUCCEEDED", updatedAt: ne, stages: [], summary: { minutesAsleep: "27", minutesAwake: "5" } });
  }

  // ---- Nightly vitals ----
  const rhr = Math.round(55 - 2 * fitness + (poor ? 4 : 0) + gauss() * 1.5);
  const hrv = Math.max(20, 52 + 6 * fitness - (poor ? 14 : 0) + gauss() * 6);
  const daily = (metric: string, value: number, unit: string, attrs?: Record<string, unknown>) => b.daily.push({ source: band, metric, date, value, unit, attrs });
  daily("resting_hr", rhr, "bpm");
  daily("hrv_rmssd_daily", Math.round(hrv), "ms");
  daily("hrv_rmssd_deep_sleep", Math.round(hrv * 1.18), "ms");
  daily("hr_non_rem", rhr + 3 + gauss(), "bpm");
  daily("hrv_entropy", 2.2 + gauss() * 0.15, "");
  const spo2 = 95.6 + rnd() * 1.8;
  daily("spo2_avg", spo2, "%", { lower: spo2 - 2.5 - rnd() * 1.5, upper: Math.min(100, spo2 + 1.8) });
  const resp = 14.2 + gauss() * 0.4 + (poor ? 0.8 : 0);
  daily("respiratory_rate", resp, "breaths/min");
  b.obs.push({ source: band, dataType: "respiratory-rate-sleep-summary", startMs: wake - 3_600_000, endMs: wake - 3_600_000, variant: "", utcOffsetS: OFF, value: resp, unit: "breaths/min", attrs: { deep: resp - 0.6, light: resp + 0.2, rem: resp + 0.7 } });
  const skin = 34.1 + gauss() * 0.25 + (poor ? 0.4 : 0);
  daily("skin_temp_nightly", skin, "°C");
  if (o > -(DAYS - 3)) daily("skin_temp_deviation", skin - 34.1, "°C");
  if (o % 7 === 0) daily("vo2max", 46 + 2 * fitness + gauss() * 0.3, "mL/kg/min");
  for (const [z, lo, hi] of [["light", 0.4, 0.6], ["moderate", 0.6, 0.85], ["vigorous", 0.85, 1], ["peak", 1, 1.15]] as const) {
    const rv = (p: number) => Math.round(rhr + p * (HRMAX - rhr));
    daily(`hr_zone_${z}_min`, z === "light" ? Math.round(HRMAX * 0.3) : rv(lo), "bpm"); daily(`hr_zone_${z}_max`, rv(hi), "bpm");
  }

  // ---- All-day heart rate (15 s) + activity per minute-ish (5 min) ----
  const hr = emptyBatch();
  const workoutStart = d0 + (17.5 + gauss() * 0.4) * 3_600_000, workoutEnd = workoutStart + (52 + rnd() * 18) * 60_000;
  let bpm = rhr + 5, steps = 0, active = 0, azm = 0;
  for (let ts = bed; ts < d0 + 86_400_000 && ts < now; ts += HR_STEP_MS) {
    if (ts > d0 + 12.2 * 3.6e6 && ts < d0 + 12.6 * 3.6e6) continue; // off-wrist gap (charging)
    const sleeping = ts < wake;
    const inW = trainingDay && ts >= workoutStart && ts <= workoutEnd;
    const phase = ((ts - workoutStart) / 1000) % 210;
    const target = sleeping ? rhr + 2 : inW ? (phase < 50 ? 0.82 * HRMAX : 0.64 * HRMAX) : (ts % 3_600_000 < 600_000 ? rhr + 38 : rhr + 16);
    bpm += (target - bpm) * 0.15 + gauss() * 1.2;
    hr.hr.push({ source: band, tMs: ts, utcOffsetS: OFF, bpm: Math.round(bpm), motion: null });
  }
  writeBatch(db, hr, null);
  for (let ts = d0 + 7 * 3.6e6; ts < d0 + 22.5 * 3.6e6 && ts < now; ts += 300_000) {
    const st = Math.max(0, Math.round((ts % 3_600_000 < 600_000 ? 380 : 55) + gauss() * 40));
    steps += st;
    const kcal = st * 0.045 + 1.2;
    active += kcal;
    b.obs.push({ source: rec, dataType: "steps", startMs: ts, endMs: ts + 300_000, variant: "", utcOffsetS: OFF, value: st, unit: "count" });
    b.obs.push({ source: rec, dataType: "distance", startMs: ts, endMs: ts + 300_000, variant: "", utcOffsetS: OFF, value: st * 0.76, unit: "m" });
    b.obs.push({ source: rec, dataType: "active-energy-burned", startMs: ts, endMs: ts + 300_000, variant: "", utcOffsetS: OFF, value: kcal, unit: "kcal" });
    if (ts % 3_600_000 < 600_000 && rnd() < 0.5) { b.obs.push({ source: rec, dataType: "active-zone-minutes", startMs: ts, endMs: ts + 60_000, variant: "FAT_BURN", utcOffsetS: OFF, value: 1, unit: "AZM" }); azm++; }
    if (rnd() < 0.08) b.obs.push({ source: rec, dataType: "floors", startMs: ts, endMs: ts + 300_000, variant: "", utcOffsetS: OFF, value: 1 + Math.round(rnd() * 2), unit: "count" });
  }
  for (let h = 9; h < 20; h += 3) if (d0 + h * 3.6e6 < now) b.obs.push({ source: rec, dataType: "sedentary-period", startMs: d0 + h * 3.6e6, endMs: d0 + (h + 1.2) * 3.6e6, variant: "", utcOffsetS: OFF, value: 72, unit: "min" });
  b.obs.push({ source: rec, dataType: "active-minutes", startMs: d0, endMs: d0 + 86_400_000, variant: "LIGHT", utcOffsetS: OFF, value: 140 + Math.round(gauss() * 20), unit: "min" });
  b.obs.push({ source: rec, dataType: "active-minutes", startMs: d0, endMs: d0 + 86_400_000, variant: "MODERATE", utcOffsetS: OFF, value: Math.max(0, 18 + Math.round(gauss() * 8)), unit: "min" });
  b.daily.push({ source: rollup, metric: "total_kcal", date, value: 1720 + active + gauss() * 40, unit: "kcal" });

  // ---- Workout: Fitbit-detected strength session + Hevy's Apple Health copy (as in the real data) ----
  if (trainingDay && workoutStart < now) {
    for (let ts = workoutStart; ts < workoutEnd; ts += 60_000) {
      if (((ts - workoutStart) / 1000) % 210 < 50) { b.obs.push({ source: rec, dataType: "active-zone-minutes", startMs: ts, endMs: ts + 60_000, variant: "CARDIO", utcOffsetS: OFF, value: 2, unit: "AZM" }); azm += 2; }
    }
    b.exercise.push({ source: { ...band }, id: `demo-ex-fitbit-${date}`, startMs: workoutStart + 6 * 60_000, endMs: workoutEnd - 4 * 60_000, startOffsetS: OFF, exerciseType: "STRENGTH_TRAINING", displayName: "Strength training",
      activeDurationS: (workoutEnd - workoutStart) / 1000 - 600, metrics: { caloriesKcal: 260 + rnd() * 60, averageHeartRateBeatsPerMinute: "131", activeZoneMinutes: "28" } });
    b.exercise.push({ source: hk, id: `demo-ex-hevy-${date}`, startMs: workoutStart, endMs: workoutEnd, startOffsetS: OFF, exerciseType: "STRENGTH_TRAINING", displayName: "Strength Training",
      activeDurationS: (workoutEnd - workoutStart) / 1000, metrics: { caloriesKcal: 240 + rnd() * 40 } });
  }
  if (cyc(o) === 6 && d0 + 10 * 3.6e6 < now) {
    const s = d0 + 10 * 3.6e6, e = s + 42 * 60_000;
    b.exercise.push({ source: band, id: `demo-ex-walk-${date}`, startMs: s, endMs: e, startOffsetS: OFF, exerciseType: "WALKING", displayName: "Walk",
      activeDurationS: 2520, metrics: { caloriesKcal: 180, steps: "4300", distanceMillimeters: "3300000", averageHeartRateBeatsPerMinute: "104" } });
  }
  if (o === -3) b.exercise.push({ source: { ...band, recordingMethod: "ACTIVELY_MEASURED" }, id: `demo-ex-short-${date}`, startMs: d0 + 15 * 3.6e6, endMs: d0 + 15 * 3.6e6 + 20_000, startOffsetS: OFF, exerciseType: "WALKING", displayName: "Walk", activeDurationS: 20, metrics: null });

  // Weight weekly, height once
  // Weight is seeded separately below (smart scale + manual), so one source of truth for the demo.
  if (o === -(DAYS - 1)) b.obs.push({ source: { ...band, recordingMethod: "MANUAL" }, dataType: "height", startMs: d0, endMs: d0, variant: "", utcOffsetS: OFF, value: 1.8, unit: "m" });
  writeBatch(db, b, null);
}

computeDerived(db, dateRange(dayStr(-(DAYS - 1)), today), TZ);
// Fictional goals and journal entries (every third habit/day left unlogged on purpose).
setSetting(db, "goals", { ...EMPTY_GOALS, stepsDaily: 9000, sleepMin: 450, bedtimeMin: 23 * 60, wakeMin: 7 * 60, azmWeekly: 150, zone2WeeklyMin: 120, cardioSessionsWeekly: 3 });
ensureDefaultHabits(db);
for (const [hi, h] of listHabits(db).entries()) {
  for (let o = STRESS ? -(DAYS - 1) : -27; o <= -1; o++) {
    if ((o + hi) % 3 === 0) continue;
    const v = h.kind === "boolean" ? ((o + hi) % 2 === 0 ? 1 : 0) : h.kind === "scale" ? 1 + (Math.abs(o * 7 + hi) % 5) : Math.abs(o + hi) % 4;
    setEntry(db, h.id, dayStr(o), v);
  }
}

// Fictional weigh-ins: a smart scale via Google most mornings (a few missed days), flat for a month, then a slow cut;
// one evening weigh-in (not the day's weight), a manual entry with a note yesterday, and today left unlogged on purpose.
// Fictional phases: a finished maintenance phase and the current cut with a goal and a target rate.
{
  const wb = emptyBatch();
  const scale: SourceDescriptor = { provider: "google", platform: "FITBIT", deviceName: "Smart scale (demo)" };
  for (let o = STRESS ? -(DAYS - 2) : -58; o <= -2; o++) {
    if (o % 9 === 0 || o === -17 || o === -16) continue; // missed mornings
    const [d0] = civilDayBounds(dayStr(o), TZ);
    const base = o < -30 ? 79.6 : 79.6 - (o + 30) * 0.045; // cut from day −30 (≈ −0.3 kg/week)
    wb.obs.push({ source: scale, dataType: "weight", startMs: d0 + 6.9 * 3.6e6, endMs: d0 + 6.9 * 3.6e6, variant: "", utcOffsetS: OFF, value: Math.round((base + gauss() * 0.35) * 10) / 10, unit: "kg" });
    if (o === -3) wb.obs.push({ source: scale, dataType: "weight", startMs: d0 + 21.5 * 3.6e6, endMs: d0 + 21.5 * 3.6e6, variant: "", utcOffsetS: OFF, value: Math.round((base + 1.3) * 10) / 10, unit: "kg" });
  }
  writeBatch(db, wb, null);
  logMorningWeight(db, { date: dayStr(-1), kg: 78.5, note: "After a salty dinner (fictional)", today, nowMs: now, tz: TZ, fbOffsetS: OFF });
  setSetting(db, "goals", { ...getSettings(db).goals, weightKg: 76 });
  createPhase(db, { kind: "maintain", name: "Maintenance", startDate: dayStr(-58), startKg: 79.6, endDate: dayStr(-31), goalKg: null, targetRateKgWeek: null });
  createPhase(db, { kind: "cut", name: "Lean-out", startDate: dayStr(-30), startKg: 79.6, endDate: null, goalKg: 76.5, targetRateKgWeek: -0.4 });
}

// Fictional category labels for the strength sessions (by weekday, as an owner might) and a fictional training plan
// starting six weeks ago, with one adjusted day next week. Some sessions deliberately miss or differ from the plan.
{
  const cats = ["push", "upper", "pull", "full_body", "legs", "upper", "full_body"]; // Mon..Sun
  const strength = db.$client.prepare("select id from exercise_sessions where id like 'demo-ex-hevy-%'").all() as { id: string }[];
  for (const { id } of strength) {
    const day = id.replace("demo-ex-hevy-", "");
    const cat = cats[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7]!;
    for (const sid of [id, `demo-ex-fitbit-${day}`]) db.$client.prepare("insert or replace into workout_annotations (session_id, name, category, effort, updated_at) values (?, null, ?, ?, ?)").run(sid, cat, 5 + (day.charCodeAt(9) % 4), now);
  }
  const T = (name: string, category: string) => ({ kind: "train", name, category });
  const R = { kind: "rest", name: null, category: null }, F = { kind: "free", name: null, category: null };
  const nextMonday = (() => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7)); return d.toISOString().slice(0, 10); })();
  const nextWed = new Date(Date.parse(`${nextMonday}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
  setSetting(db, "trainingPlan", {
    since: dayStr(-41), previous: [],
    split: [T("Push", "push"), R, T("Pull", "pull"), F, T("Legs", "legs"), F, R],
    overrides: { [nextWed]: { kind: "rest", name: "Travel", category: null } },
  } as never);
}

// One labelled workout (fictional owner label), written for both sessions of the grouped workout.
const lastStrength = db.$client.prepare("select id, start_ms from exercise_sessions where id like 'demo-ex-hevy-%' order by start_ms desc limit 1").get() as { id: string } | undefined;
if (lastStrength) {
  const day = lastStrength.id.replace("demo-ex-hevy-", "");
  for (const id of [lastStrength.id, `demo-ex-fitbit-${day}`]) db.$client.prepare("insert or replace into workout_annotations (session_id, name, category, effort, updated_at) values (?, 'Push day', 'push', 7, ?)").run(id, now);
}
// Fictional nutrition: a small food library (demo products, custom foods, a recipe and a saved meal) and ~5 weeks of
// diary with realistic gaps: some days unlogged, some logged but not marked complete, today partly logged, tomorrow planned.
{
  const id = (r: { ok: boolean; id?: string }) => { if (!r.ok || !r.id) throw new Error("seed food failed"); return r.id; };
  // The sparkling water is left out of the library so the scan-and-save flow can be shown and tested.
  const P = Object.fromEntries(DEMO_PRODUCTS.filter((p) => p.code !== DEMO_CODES.water).map((p) => [p.code, id(saveProduct(db, p, { now: now - 40 * 86_400_000 }))]));
  const n = (v: Partial<typeof EMPTY_NUTRIENTS>) => ({ ...EMPTY_NUTRIENTS, ...v });
  const rice = id(createCustomFood(db, { name: "Basmati rice (dry)", brand: null, basis: "100g", nutrients: n({ kcal: 350, protein: 8, carbs: 77, fat: 0.8, fibre: 1.5, salt: 0 }), servings: [], note: "Weigh dry (fictional)" }));
  const banana = id(createCustomFood(db, { name: "Banana", brand: null, basis: "100g", nutrients: n({ kcal: 89, protein: 1.1, carbs: 20, fat: 0.3, sugars: 12, fibre: 2.6 }), servings: [{ label: "1 medium (120 g)", amount: 120 }], note: null }));
  id(createCustomFood(db, { name: "Butcher minced beef 5 %", brand: "Local butcher (fictional)", basis: "100g", nutrients: n({ kcal: 125, protein: 21, carbs: 0, fat: 4.5, satFat: 2 }), servings: [], note: null, storeItem: { item: "2123456", weightEncoded: true } }));
  const prep = id(saveRecipe(db, { kind: "recipe", name: "Chicken & rice meal prep", note: "Weighed after cooking (fictional)", cookedGrams: 1400, servings: 4, items: [
    { foodId: P[DEMO_CODES.chicken]!, amount: { quantity: 600, unit: "g" } }, { foodId: rice, amount: { quantity: 300, unit: "g" } } ] }));
  const breakfast = id(saveRecipe(db, { kind: "meal", name: "Usual breakfast", note: null, cookedGrams: null, servings: 1, items: [
    { foodId: P[DEMO_CODES.oats]!, amount: { quantity: 80, unit: "g" } }, { foodId: P[DEMO_CODES.skyr]!, amount: { quantity: 1, unit: "serving", servingLabel: "1 pot (150 g)" } }, { foodId: banana, amount: { quantity: 1, unit: "serving", servingLabel: "1 medium (120 g)" } } ] }));
  setFavourite(db, P[DEMO_CODES.skyr]!, true);
  setFavourite(db, prep, true);
  setSetting(db, "nutrition", { targets: { kcal: 2200, protein: 150, carbs: 230, fat: 70, fibre: 30 }, meals: DEFAULT_MEALS, waterTargetMl: 2500, waterQuickMl: [250, 330, 500], searchScope: "belgium", offContact: null });
  if (STRESS) {
    // A large fictional library so food search is measured against a realistic size.
    const words = ["oat", "rice", "bean", "apple", "pear", "yoghurt", "cheese", "bread", "pasta", "tomato", "chicken", "tofu", "lentil", "salmon", "almond"];
    for (let i = 0; i < 1500; i++) {
      id(createCustomFood(db, { name: `Fictional ${words[i % words.length]} ${words[(i * 7) % words.length]} ${i}`, brand: i % 3 ? "Demo brand (fictional)" : null, basis: "100g",
        nutrients: n({ kcal: 50 + (i % 400), protein: i % 30, carbs: i % 60, fat: i % 25 }), servings: [], note: null }));
    }
  }
  for (let o = STRESS ? -(DAYS - 1) : -34; o <= 1; o++) {
    const date = dayStr(o), t0 = now + o * 86_400_000;
    if (o < 0 && (o % 9 === -4 || o === -20)) continue; // unlogged days: missing, never zero
    const status = o > 0 ? "planned" as const : "eaten" as const;
    const at = (h: number) => t0 - 12 * 3.6e6 + h * 3.6e6;
    db.transaction(() => {
      // Breakfast: the saved meal (logged as its three foods).
      logFood(db, { foodId: breakfast, date, meal: "breakfast", amount: { quantity: 1, unit: "serving" }, status }, at(7));
      if (o === 0) return; // today: only breakfast so far
      logFood(db, { foodId: P[DEMO_CODES.bread]!, date, meal: "lunch", amount: { quantity: 4, unit: "serving", servingLabel: "1 slice (35 g)" }, status }, at(12));
      logFood(db, { foodId: P[DEMO_CODES.chicken]!, date, meal: "lunch", amount: { quantity: 150 + (o % 3) * 25, unit: "g" }, status }, at(12));
      logFood(db, { foodId: prep, date, meal: "dinner", amount: { quantity: 1.5 + (o % 4 === 0 ? 0.5 : 0), unit: "serving" }, status }, at(19));
      logFood(db, { foodId: P[DEMO_CODES.skyr]!, date, meal: "snacks", amount: { quantity: 250, unit: "g" }, status }, at(15));
      if (o % 2 === 0) logFood(db, { foodId: P[DEMO_CODES.bar]!, date, meal: "snacks", amount: { quantity: 1, unit: "serving" }, status }, at(16));
      if (o % 5 === 0) logFood(db, { foodId: P[DEMO_CODES.cola]!, date, meal: "snacks", amount: { quantity: 330, unit: "ml" }, status }, at(15));
      if (o % 7 === -2) logQuick(db, { date, meal: "dinner", name: "Restaurant dessert (estimate)", values: n({ kcal: 450 }), status }, at(21));
      if (o % 6 === -1) logFood(db, { foodId: P[DEMO_CODES.granola]!, date, meal: "snacks", amount: { quantity: 45, unit: "g" }, status }, at(10));
    });
    if (o < 0 && o % 8 !== -3) setDayComplete(db, date, true); // some logged days left incomplete on purpose
    if (o <= 0) for (const ml of o === 0 ? [500, 330] : [500, 500, 330, 250 + (o % 3) * 250]) addWater(db, date, ml, at(9));
  }

  // ---- 0.9.3: fictional supplements (your own doses in real use; nothing here is a recommendation) and routines
  const sup = (name: string, dose: number, unit: string, timeOfDay: "morning" | "evening", weekdays: number[]) => {
    const r = createSupplement(db, { name, brand: null, dose, unit, timeOfDay, note: null, weekdays, nutrients: null, countNutrients: false }, now - 40 * 86_400_000);
    if (!r.ok) throw new Error(r.error);
    return r.id;
  };
  const s1 = sup("Supplement A (demo)", 5, "g", "morning", [0, 1, 2, 3, 4, 5, 6]);
  const s2 = sup("Supplement B (demo)", 1, "capsule", "morning", [0, 1, 2, 3, 4, 5, 6]);
  const s3 = sup("Supplement C (demo)", 2, "softgel", "evening", [1, 3, 5]);
  for (let o = -27; o <= -1; o++) {
    const date = dayStr(o);
    if (o % 6 === -2) continue; // a day without records
    for (const [id, skipEvery] of [[s1, 9], [s2, 5], [s3, 4]] as const) {
      const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
      if (id === s3 && ![1, 3, 5].includes(wd)) continue;
      recordSupplement(db, { supplementId: id, date, status: o % skipEvery === 0 ? "skipped" : "taken" }, TZ, now + o * 86_400_000);
    }
  }
  recordSupplement(db, { supplementId: s1, date: today, status: "taken" }, TZ, now);
  const training = routineFromDay(db, dayStr(-1), "Training day (demo)", {}, now);
  const rest = routineFromDay(db, dayStr(-2), "Rest day (demo)", { includeSupplements: false }, now);
  if (training.ok) updateRoutine(db, training.id, { weekdays: [1, 3, 5], favourite: true, supplementIds: [s1, s2, s3] }, now);
  if (rest.ok) updateRoutine(db, rest.id, { weekdays: [0, 2, 4, 6], supplementIds: [s1, s2] }, now);
  setFavourite(db, "ref:ciqual:9104", true); // a generic food among the favourites
}

// Google's own daily HR summary, consistent with the samples above.
const rows = db.$client.prepare(`select date((t_ms + 3600000) / 1000, 'unixepoch') as d, min(bpm) mn, avg(bpm) av, max(bpm) mx from heart_rate_samples group by 1`).all() as { d: string; mn: number; av: number; mx: number }[];
const rb = emptyBatch();
for (const r of rows) rb.daily.push({ source: rollup, metric: "hr_day_min", date: r.d, value: r.mn, unit: "bpm" }, { source: rollup, metric: "hr_day_avg", date: r.d, value: r.av, unit: "bpm" }, { source: rollup, metric: "hr_day_max", date: r.d, value: r.mx, unit: "bpm" });
writeBatch(db, rb, null);
db.$client.prepare(`insert into sync_state (provider, stream, synced_through_ms, last_success_at, rows_total) values ('google', 'heart-rate', ?, ?, ?)`).run(now, now, rows.length);
console.log(`Seeded FICTIONAL ${STRESS ? "stress" : "demo"} data (${DAYS} days, heart rate every ${HR_STEP_MS / 1000} s) into ${FILE}.${STRESS ? "" : " Run with DEMO_MODE=1."}`);
