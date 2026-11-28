/**
 * Nutrition preferences. Every target is optional (null = not set): Baseline does not assume calorie or macro targets.
 * Validated on read so a damaged or older settings row can never break a page.
 */
import { EMPTY_TARGETS, type Targets } from "./diary";

export interface Meal { id: string; name: string }
export const DEFAULT_MEALS: Meal[] = [
  { id: "breakfast", name: "Breakfast" }, { id: "lunch", name: "Lunch" }, { id: "dinner", name: "Dinner" }, { id: "snacks", name: "Snacks" },
];
export const MAX_MEALS = 8;

export interface NutritionSettings {
  targets: Targets;
  meals: Meal[];
  /** Daily water target in ml (null = none). */
  waterTargetMl: number | null;
  /** Quick-add amounts for water, ml. */
  waterQuickMl: number[];
  /** Open Food Facts name search: Belgian products first, or all countries. */
  searchScope: "belgium" | "world";
  /** Open Food Facts asks apps to identify themselves; optional contact you choose to send in the User-Agent. */
  offContact: string | null;
}

const num = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);
const LIMITS: Record<keyof Targets, [number, number]> = { kcal: [500, 10000], protein: [1, 600], carbs: [1, 1500], fat: [1, 500], fibre: [1, 150] };

export function normaliseNutritionSettings(v: unknown): NutritionSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const t = (o.targets && typeof o.targets === "object" ? o.targets : {}) as Record<string, unknown>;
  const targets = { ...EMPTY_TARGETS };
  for (const k of Object.keys(LIMITS) as (keyof Targets)[]) targets[k] = num(t[k], ...LIMITS[k]);
  const meals: Meal[] = [];
  if (Array.isArray(o.meals)) {
    for (const m of o.meals) {
      if (!m || typeof m !== "object") continue;
      const { id, name } = m as Record<string, unknown>;
      if (typeof id !== "string" || !/^[a-z0-9-]{1,40}$/.test(id) || meals.some((x) => x.id === id)) continue;
      if (typeof name !== "string" || !name.trim()) continue;
      meals.push({ id, name: name.trim().slice(0, 30) });
      if (meals.length >= MAX_MEALS) break;
    }
  }
  const quick = Array.isArray(o.waterQuickMl) ? o.waterQuickMl.map((x) => num(x, 10, 3000)).filter((x): x is number => x !== null).slice(0, 4) : [];
  const contact = typeof o.offContact === "string" && /^[\w.+@:/-]{3,80}$/.test(o.offContact.trim()) ? o.offContact.trim() : null;
  return {
    targets,
    meals: meals.length ? meals : DEFAULT_MEALS,
    waterTargetMl: num(o.waterTargetMl, 250, 10000),
    waterQuickMl: quick.length ? quick : [250, 330, 500],
    searchScope: o.searchScope === "world" ? "world" : "belgium",
    offContact: contact,
  };
}
