/**
 * Every page's read model, as called by the pages, for performance profiling (readmodels.ts) and output equivalence
 * checks (snapshot.ts). Import AFTER the runtime environment (BASELINE_HOME, DATABASE_PATH) has been set.
 */
export async function loadModels() {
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
  const c = views.ctx();
  const client = getDb().$client;
  const workoutId = (client.prepare("select id from exercise_sessions where id like 'demo-ex-fitbit-%' order by start_ms desc limit 1").get() as { id: string } | undefined)?.id ?? "";
  const month = c.today.slice(0, 7);
  const models: [string, () => unknown][] = [
    ["today", () => views.todayView(c.today, c)],
    ["sleep", () => views.sleepView(c.today, c)],
    ["health index", () => views.healthIndex(c.today, c)],
    ["health monitor", () => A.monitor.monitorView(c.db, c.today, c.fb)],
    ["training 30d", () => views.trainingView("30d", c)],
    ["trends 30d (6 metrics)", () => views.trendSeries(["recovery", "hrv", "resting_hr", "sleep_asleep", "steps", "strain"], "30d", c.today, c)],
    ["metric hrv 1y", () => A.values.metricDetail(c.db, "hrv", "1y", c.today, c.fb)],
    ["metric steps 90d", () => A.values.metricDetail(c.db, "steps", "90d", c.today, c.fb)],
    ["metric resp_deep 90d", () => A.values.metricDetail(c.db, "resp_deep", "90d", c.today, c.fb)],
    ["cardio", () => A.cardio.cardioView(c.db, c.today, c.fb, c.tz)],
    ["goals", () => A.goals.goalsView(c.db, c.today, c.fb, c.tz)],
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
    ["nutrition day", () => [A.nutrition.nutritionDay(c.db, c.today, c.today, c.tz, c.fb), A.nutrition.foodPicker(c.db, c.today)]],
    ["nutrition trends 90d", () => A.nutrition.nutritionHistory(c.db, c.today, c.fb, "90d")],
    ["nutrition trends all", () => A.nutrition.nutritionHistory(c.db, c.today, c.fb, "all")],
    ["food library list", () => A.library.libraryFoods(c.db)],
    ["food search 'apple'", () => [A.library.searchLibrary(c.db, "apple"), A.library.searchCache(c.db, "apple")]],
  ];
  return { models, client, close: () => client.close() };
}
