import type { DB } from "../db/client";
import { healthIndex, sleepView, todayView, trainingView, trendSeries, type Ctx } from "../views";
import { METRICS } from "./registry";
import { metricDetail } from "./values";
import { cardioView } from "./cardio";
import { goalsView } from "./goals";
import { bodyView } from "./body";
import { reportView } from "./reports";
import { associationsView } from "./associations";
import { monitorView } from "./monitor";
import { calendarView } from "./calendar";
import { timelineView } from "./timeline";
import { planView } from "./planner";
import { weightHistory, weightView, WEIGHT_RANGES, type WeightRange } from "./weight";
import { foodPicker, nutritionDay, nutritionHistory, NUTRITION_RANGES, type NutritionRange } from "./nutrition";
import { listWorkouts, workoutDetail } from "./workouts";
import { civilDayBounds } from "@/lib/time";
import { libraryFoods } from "../food/library";

/**
 * Every page's read model, as one list (validation@1). Used by `npm run check:analytics` on real data (timings and
 * status only, never values) and by tests/integration/validation.test.ts on empty, sparse, duplicated and DST data.
 * When a page is added, add its read model here so both checks cover it.
 */
export function allViews(db: DB, today: string, fb: number, tz: string): [string, () => unknown][] {
  const c: Ctx = { db, tz, fb, today };
  const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const out: [string, () => unknown][] = [
    ["today", () => todayView(today, c)], ["today −1", () => todayView(shift(today, -1), c)],
    ["sleep", () => sleepView(today, c)], ["health", () => healthIndex(today, c)],
    ["trends 30d", () => trendSeries(METRICS.map((m) => m.id), "30d", today, c)], ["trends 1y", () => trendSeries(["recovery", "hrv", "steps", "strain"], "1y", today, c)],
    ["training 90d", () => trainingView("90d", c)],
    ["cardio", () => cardioView(db, today, fb, tz)],
    ["goals", () => goalsView(db, today, fb, tz)],
    ["body", () => bodyView(db, today, fb, tz)],
    ["report week", () => reportView(db, "week", today, today, fb, tz)], ["report month", () => reportView(db, "month", today, today, fb, tz)],
    ["associations", () => associationsView(db, today, fb)],
    ["monitor", () => monitorView(db, today, fb)],
    ["calendar", () => calendarView(db, month, today, fb, tz)], ["calendar prev", () => calendarView(db, shift(`${month}-01`, -1).slice(0, 7), today, fb, tz)],
    ["timeline", () => timelineView(db, today, tz)], ["timeline −1", () => timelineView(db, shift(today, -1), tz)],
    ["training plan", () => planView(db, today, tz)],
    ...(Object.keys(WEIGHT_RANGES) as WeightRange[]).map((r): [string, () => unknown] => [`weight ${r}`, () => weightView(db, today, fb, tz, r)]),
    ["weight history", () => weightHistory(db, fb, tz)],
    ["nutrition day", () => nutritionDay(db, today, today, tz, fb)], ["nutrition tomorrow", () => nutritionDay(db, shift(today, 1), today, tz, fb)],
    ["food picker", () => foodPicker(db, today)], ["food library", () => libraryFoods(db, ["product", "custom", "recipe", "meal"], 1000)],
    ...(Object.keys(NUTRITION_RANGES) as NutritionRange[]).map((r): [string, () => unknown] => [`nutrition ${r}`, () => nutritionHistory(db, today, fb, r)]),
    ...METRICS.map((m): [string, () => unknown] => [`metric ${m.id}`, () => metricDetail(db, m.id, "90d", today, fb)]),
  ];
  const [a] = civilDayBounds(shift(today, -90), tz), [, b] = civilDayBounds(today, tz);
  out.push(["workouts", () => {
    const ws = listWorkouts(db, a, b, tz);
    for (const w of ws.slice(-20)) workoutDetail(db, w.id, tz);
    return ws;
  }]);
  return out;
}

/** Run every read model; returns failures (name + message) and timings. Never returns values. */
export function runAllViews(db: DB, today: string, fb: number, tz: string) {
  const results: { name: string; ms: number; error: string | null }[] = [];
  for (const [name, fn] of allViews(db, today, fb, tz)) {
    const t0 = performance.now();
    let error: string | null = null;
    try { fn(); } catch (e) { error = (e as Error).stack?.split("\n").slice(0, 3).join(" | ") ?? String(e); }
    results.push({ name, ms: performance.now() - t0, error });
  }
  return results;
}
