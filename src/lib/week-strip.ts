/**
 * Week strip (rc.5, Concept D): the seven days (Monday–Sunday) around the shown day, each with one small indicator the
 * person chooses. Pure; the server fills in the values (src/server/week-strip.ts). Missing data is "no indicator",
 * never 0; future days have none.
 */
import type { FeatureFlags } from "./features";

export const WEEK_INDICATORS = ["calories", "protein", "weighed"] as const;
export type WeekIndicator = (typeof WEEK_INDICATORS)[number];

export const INDICATOR_INFO: Record<WeekIndicator, { label: string; legend: string; feature: "nutrition" | "weight" }> = {
  calories: { label: "Calories", legend: "Rings: calories eaten against your target", feature: "nutrition" },
  protein: { label: "Protein", legend: "Rings: protein eaten against your target", feature: "nutrition" },
  weighed: { label: "Weigh-ins", legend: "Dots: days with a weigh-in", feature: "weight" },
};

/** The indicators that make sense with the parts of Baseline that are on. */
export function availableIndicators(on: FeatureFlags): WeekIndicator[] {
  return WEEK_INDICATORS.filter((k) => on[INDICATOR_INFO[k].feature]);
}

/** The chosen indicator if it is still available, else the first available one; null = the strip shows no indicator. */
export function resolveIndicator(saved: unknown, on: FeatureFlags): WeekIndicator | null {
  const avail = availableIndicators(on);
  return avail.includes(saved as WeekIndicator) ? (saved as WeekIndicator) : avail[0] ?? null;
}

const DAY = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Monday–Sunday of the ISO week that contains `date` (YYYY-MM-DD). */
export function weekOf(date: string): string[] {
  const ms = toMs(date);
  const dow = (new Date(ms).getUTCDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 7 }, (_, i) => toDate(ms + (i - dow) * DAY));
}
export const shiftDays = (date: string, n: number) => toDate(toMs(date) + n * DAY);
