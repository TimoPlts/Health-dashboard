/**
 * Per-page read-model profile against a FICTIONAL stress database: time (cold + median warm), SQL statements executed,
 * distinct statements, and the most repeated statements. Finds slow and repeated database work.
 *
 *   npx tsx scripts/perf/readmodels.ts --db <stress.db> [--runs 5] [--only today,sleep] [--json out.json]
 *
 * Works on a copy of the database in a temporary runtime home; prints SQL shapes and counts, never values.
 */
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const SRC = arg("db"); if (!SRC) throw new Error("--db is required");
const RUNS = Number(arg("runs", "5")), ONLY = arg("only")?.split(","), JSON_OUT = arg("json");
const home = mkdtempSync(path.join(os.tmpdir(), "baseline-rm-"));
const file = path.join(home, "rm.db");
copyFileSync(SRC, file);
Object.assign(process.env, { BASELINE_HOME: home, DATABASE_PATH: file, HOME_TIME_ZONE: "Europe/Brussels", BASELINE_DISABLE_SCHEDULER: "1", DEMO_MODE: "" });

const { db: getDb } = await import("../../src/server/db/client");
const views = await import("../../src/server/views");
const A = {
  assoc: await import("../../src/server/analytics/associations"), body: await import("../../src/server/analytics/body"),
  calendar: await import("../../src/server/analytics/calendar"), cardio: await import("../../src/server/analytics/cardio"),
  goals: await import("../../src/server/analytics/goals"), monitor: await import("../../src/server/analytics/monitor"),
  planner: await import("../../src/server/analytics/planner"), reports: await import("../../src/server/analytics/reports"),
  timeline: await import("../../src/server/analytics/timeline"), values: await import("../../src/server/analytics/values"),
  weight: await import("../../src/server/analytics/weight"), workouts: await import("../../src/server/analytics/workouts"),
  nutrition: await import("../../src/server/analytics/nutrition"), library: await import("../../src/server/food/library"),
};

// ---- statement instrumentation ----
const client = getDb().$client;
type Stat = { n: number; ms: number };
let stats = new Map<string, Stat>();
const origPrepare = client.prepare.bind(client);
(client as unknown as { prepare: typeof client.prepare }).prepare = ((sql: string) => {
  const st = origPrepare(sql);
  const key = sql.replace(/\s+/g, " ").trim();
  for (const m of ["all", "get", "run", "iterate"] as const) {
    const f = (st as unknown as Record<string, (...a: unknown[]) => unknown>)[m]!.bind(st);
    (st as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => {
      const t = performance.now();
      try { return f(...a); } finally { const s = stats.get(key) ?? { n: 0, ms: 0 }; s.n++; s.ms += performance.now() - t; stats.set(key, s); }
    };
  }
  return st;
}) as typeof client.prepare;

const c = views.ctx();
const workoutId = (client.prepare("select id from exercise_sessions where id like 'demo-ex-fitbit-%' order by start_ms desc limit 1").get() as { id: string } | undefined)?.id ?? "";
const month = c.today.slice(0, 7);
const models: [string, () => unknown][] = [
  ["today", () => views.todayView(c.today, c)],
  ["sleep", () => views.sleepView(c.today, c)],
  ["health", () => { views.healthIndex(c.today, c); A.monitor.monitorView(c.db, c.today, c.fb); }],
  ["training 30d", () => views.trainingView("30d", c)],
  ["trends 30d (6 metrics)", () => views.trendSeries(["recovery", "hrv", "resting_hr", "sleep_asleep", "steps", "strain"], "30d", c.today, c)],
  ["metric hrv 1y", () => A.values.metricDetail(c.db, "hrv", "1y", c.today, c.fb)],
  ["metric steps 90d", () => A.values.metricDetail(c.db, "steps", "90d", c.today, c.fb)],
  ["cardio", () => A.cardio.cardioView(c.db, c.today, c.fb, c.tz)],
  ["goals", () => A.goals.goalsView(c.db, c.today, c.fb, c.tz)],
  ["monitor", () => A.monitor.monitorView(c.db, c.today, c.fb)],
  ["calendar", () => A.calendar.calendarView(c.db, month, c.today, c.fb, c.tz)],
  ["timeline", () => A.timeline.timelineView(c.db, c.today, c.tz)],
  ["body", () => A.body.bodyView(c.db, c.today, c.fb, c.tz)],
  ["weight 90d", () => A.weight.weightView(c.db, c.today, c.fb, c.tz, "90d")],
  ["weight all", () => A.weight.weightView(c.db, c.today, c.fb, c.tz, "all")],
  ["weight history", () => A.weight.weightHistory(c.db, c.fb, c.tz)],
  ["journal associations", () => A.assoc.associationsView(c.db, c.today, c.fb)],
  ["report week", () => A.reports.reportView(c.db, "week", c.today, c.today, c.fb, c.tz)],
  ["report month", () => A.reports.reportView(c.db, "month", c.today, c.today, c.fb, c.tz)],
  ["training plan", () => A.planner.planView(c.db, c.today, c.tz)],
  ["workout detail", () => A.workouts.workoutDetail(c.db, workoutId, c.tz)],
  ["nutrition day", () => { A.nutrition.nutritionDay(c.db, c.today, c.today, c.tz, c.fb); A.nutrition.foodPicker(c.db, c.today); }],
  ["nutrition trends 90d", () => A.nutrition.nutritionHistory(c.db, c.today, c.fb, "90d")],
  ["nutrition trends all", () => A.nutrition.nutritionHistory(c.db, c.today, c.fb, "all")],
  ["food library list", () => A.library.libraryFoods(c.db)],
  ["food search 'apple'", () => { A.library.searchLibrary(c.db, "apple"); A.library.searchCache(c.db, "apple"); }],
];

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };
const out: Record<string, unknown> = {};
for (const [name, fn] of models) {
  if (ONLY && !ONLY.some((o) => name.startsWith(o))) continue;
  const t = performance.now(); fn(); const cold = performance.now() - t;
  const warm: number[] = []; let last = new Map<string, Stat>();
  for (let i = 0; i < RUNS; i++) { stats = new Map(); const s = performance.now(); fn(); warm.push(performance.now() - s); last = stats; }
  const executed = [...last.values()].reduce((a, s) => a + s.n, 0);
  const sqlMs = [...last.values()].reduce((a, s) => a + s.ms, 0);
  const repeated = [...last.entries()].filter(([, s]) => s.n > 1).sort((a, b) => b[1].n - a[1].n).slice(0, 3);
  const slowest = [...last.entries()].sort((a, b) => b[1].ms - a[1].ms).slice(0, 2);
  out[name] = { cold, median: median(warm), statements: executed, distinct: last.size, sqlMs, repeated: repeated.map(([k, s]) => ({ n: s.n, sql: k.slice(0, 140) })), slowest: slowest.map(([k, s]) => ({ ms: s.ms, n: s.n, sql: k.slice(0, 140) })) };
  console.log(`${name.padEnd(26)} cold ${cold.toFixed(0).padStart(6)} ms · warm ${median(warm).toFixed(1).padStart(7)} ms · ${String(executed).padStart(5)} stmts (${last.size} distinct, SQL ${sqlMs.toFixed(0)} ms)`);
  for (const [k, s] of repeated) if (s.n >= 5) console.log(`      ×${s.n}  ${k.slice(0, 120)}`);
  for (const [k, s] of slowest) if (s.ms >= 20) console.log(`      ${s.ms.toFixed(0)} ms  ${k.slice(0, 120)}`);
}
console.log(`heap ${(process.memoryUsage().heapUsed / 1e6).toFixed(0)} MB · rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(out, null, 2));
getDb().$client.close();
rmSync(home, { recursive: true, force: true });
