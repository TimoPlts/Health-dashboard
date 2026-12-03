import type { DB } from "../db/client";
import { getSettings } from "../settings";
import { completeDays, entriesBetween, entriesFor, nutrientsOf, waterBetween, waterFor, type EntryRow } from "../food/diary";
import { favouriteFoods, libraryFoods, usedFoods } from "../food/library";
import { supplementNutrients } from "../supplements";
import { weightData, listPhases } from "../weight";
import { METRIC_BY_ID } from "./registry";
import { metricSeries } from "./values";
import { daysBetween } from "@/lib/metrics/periods";
import { observedRate, phaseOn } from "@/lib/metrics/weight-tracker";
import { trendAt } from "@/lib/metrics/weight";
import { EMPTY_NUTRIENTS, macroSplit, roundNutrients, sumNutrients, type NutrientTotals } from "@/lib/nutrition/nutrients";
import { adherence, averageDays, energyBalanceDays, ENERGY_BALANCE_VERSION, type DaySummary } from "@/lib/nutrition/diary";

export const NUTRITION_RANGES = { "7d": 7, "30d": 30, "90d": 90, "6m": 182, "1y": 365, all: 0 } as const;
export type NutritionRange = keyof typeof NUTRITION_RANGES;
export const isNutritionRange = (v: unknown): v is NutritionRange => typeof v === "string" && v in NUTRITION_RANGES;

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const timeFmt = (tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });

const plain = (t: NutrientTotals) => ({ values: roundNutrients(t.values), missing: t.missing, count: t.count });

function entryView(e: EntryRow, tf: Intl.DateTimeFormat) {
  return {
    id: e.id, meal: e.meal, name: e.name, brand: e.brand, kind: e.kind, foodId: e.foodId, quantity: e.quantity, unit: e.unit, servingLabel: e.servingLabel,
    servingAmount: e.servingAmount, basis: e.basis, status: e.status, time: e.timeMs !== null ? tf.format(e.timeMs) : null, timeMs: e.timeMs,
    nutrients: roundNutrients(nutrientsOf(e)), per: e.per,
  };
}
export type DiaryEntryView = ReturnType<typeof entryView>;

/**
 * Day summaries from stored entries: eaten entries only (planned entries never count as intake), plus taken
 * supplements whose nutrients you chose to count (supplements@1).
 */
function summaries(db: DB, from: string, to: string): Map<string, DaySummary> {
  const rows = entriesBetween(db, from, to).filter((e) => e.status === "eaten");
  const complete = completeDays(db, from, to);
  const sup = supplementNutrients(db, from, to);
  const by = new Map<string, EntryRow[]>();
  for (const r of rows) by.set(r.date, [...(by.get(r.date) ?? []), r]);
  const out = new Map<string, DaySummary>();
  for (const d of new Set([...by.keys(), ...complete, ...sup.keys()])) {
    out.set(d, { date: d, complete: complete.has(d), totals: sumNutrients([...(by.get(d) ?? []).map(nutrientsOf), ...(sup.get(d) ?? []).map((x) => x.nutrients)]) });
  }
  return out;
}

/** One diary day (diary@1): meals with entries, eaten vs planned totals, targets, water and Google's expenditure estimate. */
export function nutritionDay(db: DB, date: string, today: string, tz: string, fb: number) {
  const s = getSettings(db).nutrition;
  const tf = timeFmt(tz);
  const entries = entriesFor(db, date);
  const known = new Set(s.meals.map((m) => m.id));
  // Entries in a meal you later removed are still shown (under their old id) so nothing disappears.
  const meals = [...s.meals, ...[...new Set(entries.map((e) => e.meal))].filter((id) => !known.has(id)).map((id) => ({ id, name: id }))];
  const mealViews = meals.map((m) => {
    const list = entries.filter((e) => e.meal === m.id);
    return {
      ...m, entries: list.map((e) => entryView(e, tf)),
      eaten: plain(sumNutrients(list.filter((e) => e.status === "eaten").map(nutrientsOf))),
      planned: plain(sumNutrients(list.filter((e) => e.status === "planned").map(nutrientsOf))),
    };
  });
  const supplements = supplementNutrients(db, date, date).get(date) ?? [];
  const eaten = sumNutrients([...entries.filter((e) => e.status === "eaten").map(nutrientsOf), ...supplements.map((x) => x.nutrients)]);
  const planned = sumNutrients(entries.filter((e) => e.status === "planned").map(nutrientsOf));
  const complete = completeDays(db, date, date).has(date);
  const total = metricSeries(db, METRIC_BY_ID.get("total_kcal")!, date, date, fb).get(date) ?? null;
  const water = waterFor(db, date);
  const t = s.targets;
  return {
    date, today, isToday: date === today, future: date > today, complete,
    meals: mealViews, eaten: plain(eaten), planned: plain(planned),
    /** Taken supplements counted in the totals above (only those with "count in nutrition" on). */
    supplements: supplements.map((x) => ({ name: x.name, kcal: x.nutrients.kcal })),
    targets: t,
    remainingKcal: t.kcal !== null && eaten.values.kcal !== null ? t.kcal - eaten.values.kcal : t.kcal,
    split: macroSplit(eaten.values),
    expenditure: total === null ? null : { kcal: total, partial: date === today },
    water: { ml: water.reduce((a, w) => a + w.ml, 0), entries: water.map((w) => ({ id: w.id, ml: w.ml, time: tf.format(w.tMs) })), targetMl: s.waterTargetMl, quick: s.waterQuickMl },
    settings: s,
  };
}
export type NutritionDayView = ReturnType<typeof nutritionDay>;

/** The add-food sheet: favourites, recent and frequent foods (with your last amount), recipes and meals. */
export function foodPicker(db: DB, today: string, meal?: string) {
  return {
    recent: usedFoods(db, today, { order: "recent", limit: 12 }),
    frequent: usedFoods(db, today, { order: "frequent", limit: 12, meal }),
    favourites: favouriteFoods(db),
    recipes: libraryFoods(db, ["recipe", "meal"], 100),
  };
}

/**
 * Nutrition history (nutrition-stats@1) for a range: per-day totals (complete days marked), averages over complete
 * days, target adherence, estimated energy balance (energy-balance@2) and the weight trend, with phase context.
 */
export function nutritionHistory(db: DB, today: string, fb: number, range: NutritionRange) {
  const s = getSettings(db).nutrition;
  const all = summaries(db, "0000-01-01", today);
  const first = [...all.keys()].sort()[0] ?? today;
  const from = range === "all" ? first : addDays(today, -(NUTRITION_RANGES[range] - 1));
  const dates = daysBetween(from < today ? from : today, today);
  const days = dates.map((d) => all.get(d) ?? { date: d, complete: false, totals: sumNutrients([]) });
  const expenditure = metricSeries(db, METRIC_BY_ID.get("total_kcal")!, dates[0]!, today, fb);
  const balance = energyBalanceDays(days, expenditure, today);
  const week = days.slice(-8, -1); // the last 7 finished days
  const wd = weightData(db, fb);
  const trendByDate = new Map(wd.trend.map((p) => [p.date, p.trendKg]));
  const phases = listPhases(db);
  const phase = phaseOn(phases, today);
  const rate = observedRate(wd.daily, dates[0]!, today);
  const weekBalance = energyBalanceDays(week, expenditure, today);
  return {
    today, range, from: dates[0]!, version: ENERGY_BALANCE_VERSION,
    hasData: all.size > 0,
    days: days.map((d) => ({
      date: d.date, complete: d.complete, count: d.totals.count, kcal: d.totals.values.kcal, missingKcal: d.totals.missing.kcal,
      protein: d.totals.values.protein, carbs: d.totals.values.carbs, fat: d.totals.values.fat, fibre: d.totals.values.fibre,
      expenditure: expenditure.get(d.date) ?? null, balance: balance.days.find((b) => b.date === d.date)?.balance ?? null,
      trendKg: trendByDate.get(d.date) ?? null,
    })),
    average: { ...averageDays(days), values: roundNutrients(averageDays(days).values) },
    week: { average: averageDays(week), balance: weekBalance, logged: week.filter((d) => d.totals.count > 0).length, complete: week.filter((d) => d.complete).length },
    adherence: adherence(days, s.targets),
    balance: { mean: balance.mean, have: balance.have, need: balance.need },
    split: (() => { const a = averageDays(days).values; return macroSplit(a); })(),
    targets: s.targets,
    weight: { trendNow: trendAt(wd.trend, today), rateKgWeek: rate?.kgPerWeek ?? null, phase: phase ? { kind: phase.kind, name: phase.name, targetRateKgWeek: phase.targetRateKgWeek } : null },
  };
}
export type NutritionHistoryView = ReturnType<typeof nutritionHistory>;

/** Compact Today card: eaten so far vs targets, plus water. */
export function nutritionCard(db: DB, today: string, tz: string, fb: number) {
  const d = nutritionDay(db, today, today, tz, fb);
  return { eaten: d.eaten, targets: d.targets, remainingKcal: d.remainingKcal, complete: d.complete, water: d.water, entries: d.meals.reduce((a, m) => a + m.entries.filter((e) => e.status === "eaten").length, 0) };
}

/**
 * Entries planned with a version before rc.8, which had an eaten/planned choice. They are kept and never counted
 * until you count or delete them (no silent change of history). Newest first; the Nutrition page lists them.
 */
export function earlierPlanned(db: DB): { count: number; days: { date: string; n: number }[] } {
  const days = db.$client.prepare("select date, count(*) n from diary_entries where status = 'planned' group by date order by date desc").all() as { date: string; n: number }[];
  return { count: days.reduce((a, d) => a + d.n, 0), days };
}

/** Per-day intake for the calendar and reports: only days with eaten entries; complete flag included. */
export function intakeByDay(db: DB, from: string, to: string) {
  const m = new Map<string, { kcal: number | null; protein: number | null; complete: boolean; count: number; missingKcal: number }>();
  for (const [d, s] of summaries(db, from, to)) {
    if (s.totals.count === 0 && !s.complete) continue;
    m.set(d, { kcal: s.totals.values.kcal, protein: s.totals.values.protein, complete: s.complete, count: s.totals.count, missingKcal: s.totals.missing.kcal });
  }
  return m;
}

export { EMPTY_NUTRIENTS };

/** Nutrition summary of a set of finished days (reports): averages over complete days, logged / complete counts, balance. */
export function nutritionPeriod(db: DB, days: string[], today: string, fb: number) {
  if (!days.length) return { logged: 0, complete: 0, avgKcal: null, avgProtein: null, balance: null as number | null, balanceDays: 0 };
  const all = summaries(db, days[0]!, days.at(-1)!);
  const list = days.map((d) => all.get(d) ?? { date: d, complete: false, totals: sumNutrients([]) });
  const avg = averageDays(list);
  const exp = metricSeries(db, METRIC_BY_ID.get("total_kcal")!, days[0]!, days.at(-1)!, fb);
  const bal = energyBalanceDays(list, exp, today);
  return { logged: list.filter((d) => d.totals.count > 0).length, complete: avg.days, avgKcal: avg.values.kcal, avgProtein: avg.values.protein, balance: bal.mean, balanceDays: bal.have };
}
