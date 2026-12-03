import type { DB } from "./db/client";
import { getSettings } from "./settings";
import { intakeByDay } from "./analytics/nutrition";
import { weightData } from "./weight";
import type { FeatureFlags } from "@/lib/features";
import { INDICATOR_INFO, availableIndicators, resolveIndicator, shiftDays, weekOf, type WeekIndicator } from "@/lib/week-strip";

export interface WeekStripDay { date: string; day: number; letter: string; future: boolean; /** 0–1 for rings; null = nothing logged or no target. */ fraction: number | null; /** A dot (weigh-ins; days logged without a target). */ dot: boolean; title: string }

/** The week strip around `date`: seven days with the chosen indicator. Values are read, never invented. */
export function weekStripView(db: DB, date: string, today: string, fb: number, on: FeatureFlags, latest: string = today) {
  const s = getSettings(db);
  const indicator: WeekIndicator | null = resolveIndicator(s.weekStrip, on);
  const days = weekOf(date);
  const intake = indicator === "calories" || indicator === "protein" ? intakeByDay(db, days[0]!, days[6]!) : null;
  const weighed = indicator === "weighed" ? new Set(weightData(db, fb).daily.map((d) => d.date)) : null;
  const target = indicator === "calories" ? s.nutrition.targets.kcal : indicator === "protein" ? s.nutrition.targets.protein : null;
  const out: WeekStripDay[] = days.map((d, i) => {
    const future = d > latest;
    const day = Number(d.slice(8));
    const letter = "MTWTFSS"[i]!;
    const name = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(Date.parse(`${d}T12:00:00Z`));
    if (future || d > today || !indicator) return { date: d, day, letter, future, fraction: null, dot: false, title: name };
    if (weighed) { const w = weighed.has(d); return { date: d, day, letter, future, fraction: null, dot: w, title: `${name}: ${w ? "weighed in" : "no weigh-in"}` }; }
    const x = intake!.get(d);
    const v = x ? (indicator === "calories" ? x.kcal : x.protein) : null;
    const unit = indicator === "calories" ? "kcal" : "g protein";
    if (v === null || v === undefined) return { date: d, day, letter, future, fraction: null, dot: false, title: `${name}: nothing logged` };
    if (!target) return { date: d, day, letter, future, fraction: null, dot: true, title: `${name}: ${Math.round(v)} ${unit}` };
    return { date: d, day, letter, future, fraction: Math.min(1, v / target), dot: false, title: `${name}: ${Math.round(v)} of ${Math.round(target)} ${unit}` };
  });
  return {
    days: out, date, today, indicator, options: availableIndicators(on).map((k) => ({ id: k, label: INDICATOR_INFO[k].label })),
    legend: indicator ? (indicator !== "weighed" && !target ? `Dots: days with ${indicator === "calories" ? "food" : "protein"} logged (set a target for rings)` : INDICATOR_INFO[indicator].legend) : null,
    /** The same weekday a week earlier / later (capped at today; null when this week already contains today). */
    prev: shiftDays(date, -7), next: days[6]! < latest ? (shiftDays(date, 7) > latest ? latest : shiftDays(date, 7)) : null,
  };
}
export type WeekStripView = ReturnType<typeof weekStripView>;
