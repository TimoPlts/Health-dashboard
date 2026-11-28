import type { DB } from "../db/client";
import { getSettings } from "../settings";
import { daysBetween } from "@/lib/metrics/periods";
import { weightChange, weightGoalProgress } from "@/lib/metrics/weight";
import { weightData } from "../weight";
import { METRIC_BY_ID } from "./registry";
import { metricSeries } from "./values";
import { shiftDate } from "./series";
import { intakeByDay } from "./nutrition";
import { energyBalanceDays } from "@/lib/nutrition/diary";
import { sumNutrients, EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";

/**
 * Weight & energy (body.ts): raw weigh-ins (Google + manual), daily means, smoothed trend, weekly / monthly change,
 * weight goal, energy expenditure history and — only when intake data exists — an estimated energy balance.
 */
export function bodyView(db: DB, today: string, fbOffsetS: number, tz: string) {
  const s = getSettings(db);
  const from = shiftDate(today, -364);
  // One weigh-in per day and the trend over the whole history (weight-trend@2), shared with the Weight dashboard.
  const all = weightData(db, fbOffsetS);
  const entries = all.entries.filter((e) => e.date >= from && e.date <= today);
  const trend = all.trend;
  const days90 = daysBetween(shiftDate(today, -89), today);
  const total = metricSeries(db, METRIC_BY_ID.get("total_kcal")!, days90[0]!, today, fbOffsetS);
  const active = metricSeries(db, METRIC_BY_ID.get("active_kcal")!, days90[0]!, today, fbOffsetS);
  // Intake from your food diary (0.8.0): complete days only, every entry with calories (energy-balance@2).
  const intake = intakeByDay(db, days90[0]!, today);
  const last14 = days90.filter((d) => d < today).slice(-14);
  const bal = energyBalanceDays(last14.map((d) => { const i = intake.get(d); return { date: d, complete: Boolean(i?.complete), totals: i && i.missingKcal === 0 && i.kcal !== null ? { ...sumNutrients([{ ...EMPTY_NUTRIENTS, kcal: i.kcal }]), count: i.count } : sumNutrients([]) }; }), total, today);
  return {
    entries: entries.reverse(),
    trend,
    latest: trend.at(-1) ?? null,
    week: weightChange(trend, today, 7),
    month: weightChange(trend, today, 30),
    goal: s.goals.weightKg !== null ? { targetKg: s.goals.weightKg, ...weightGoalProgress(trend, today, s.goals.weightKg) } : null,
    energy: {
      points: days90.map((d) => ({ date: d, total: total.get(d) ?? null, active: active.get(d) ?? null })),
      balance: bal.mean !== null ? { status: "ok" as const, meanKcal: bal.mean, days: bal.have } : { status: "insufficient" as const, have: bal.have, need: bal.need },
      intakeSource: "Baseline food diary" as string | null,
    },
  };
}
