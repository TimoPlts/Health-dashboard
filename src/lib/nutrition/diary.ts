/**
 * Food diary arithmetic (diary@1), recipes (recipe@1) and nutrition summaries (nutrition-stats@1). Pure.
 *
 * Snapshots: a diary entry stores the food's values per basis unit at the moment it was logged. Its nutrients are
 * always computed from that snapshot and the quantity, so editing or refreshing a food later never rewrites what you ate.
 */
import { EMPTY_NUTRIENTS, NUTRIENT_KEYS, hasCoreNutrients, scaleNutrients, sumNutrients, type NutrientTotals, type Nutrients } from "./nutrients";

/** What values are given per: 100 g, 100 ml, or one serving / one item (quick entries, recipes by serving). */
export type Basis = "100g" | "100ml" | "serving";
export type Unit = "g" | "ml" | "serving";
export const BASIS_UNIT: Record<Basis, Unit> = { "100g": "g", "100ml": "ml", serving: "serving" };

export interface EntrySnapshot {
  basis: Basis;
  /** Values per 100 g / 100 ml, or per 1 serving when basis = serving. */
  per: Nutrients;
  quantity: number;
  unit: Unit;
  /** Size of one serving in g / ml (for basis 100g / 100ml logged by serving). */
  servingAmount: number | null;
}

/** Amount in the basis' own unit (g, ml or servings), or null if the unit cannot be converted. */
export function baseAmount(e: Pick<EntrySnapshot, "basis" | "quantity" | "unit" | "servingAmount">): number | null {
  if (!(e.quantity > 0)) return null;
  if (e.basis === "serving") return e.unit === "serving" ? e.quantity : null;
  if (e.unit === "serving") return e.servingAmount !== null && e.servingAmount > 0 ? e.quantity * e.servingAmount : null;
  // Grams and millilitres are not converted into each other (density unknown).
  return e.unit === BASIS_UNIT[e.basis] ? e.quantity : null;
}

export function entryNutrients(e: EntrySnapshot): Nutrients {
  const amt = baseAmount(e);
  if (amt === null) return { ...EMPTY_NUTRIENTS };
  return e.basis === "serving" ? scaleNutrients(e.per, amt, 1) : scaleNutrients(e.per, amt, 100);
}

export const totalOf = (entries: EntrySnapshot[]): NutrientTotals => sumNutrients(entries.map(entryNutrients));

// ---------------------------------------------------------------------------------------------------------------
// Recipes

export interface Ingredient { name: string; basis: Basis; per: Nutrients; quantity: number; unit: Unit; servingAmount: number | null }
export interface RecipeYield {
  /** Weight of the finished dish in g, if you weighed it (lets you log the dish by weight). */
  cookedGrams: number | null;
  /** Number of servings the recipe makes (≥ 1). */
  servings: number;
}
export interface RecipeResult {
  total: Nutrients;
  /** Nutrients that are unknown for the recipe because at least one ingredient lacks them. */
  incomplete: (keyof Nutrients)[];
  perServing: Nutrients;
  /** Per 100 g of the finished dish; null without a cooked weight. */
  per100g: Nutrients | null;
  /** Sum of the ingredient weights (raw, as weighed) in g; ml counted as g only where an ingredient was in ml is reported separately. */
  ingredientGrams: number;
  ingredientMl: number;
}

/**
 * Recipe totals. Ingredient amounts are what you weighed **before** cooking, with each ingredient's values for that
 * state (usually raw or as sold). Cooking is assumed to change only the weight (water loss or gain), not the energy
 * or macros: no retention factors are applied, because they depend on method and time and labels do not give them.
 * With the cooked weight, per-100 g values of the finished dish = total ÷ cooked weight × 100. A nutrient missing on
 * any ingredient is unknown for the whole recipe (a partial sum would understate it without saying so).
 */
export function computeRecipe(items: Ingredient[], y: RecipeYield): RecipeResult {
  const parts = items.map((i) => ({ i, n: entryNutrients(i), amt: baseAmount(i) }));
  const totals = sumNutrients(parts.map((p) => p.n));
  const total = { ...totals.values };
  const incomplete: (keyof Nutrients)[] = [];
  for (const k of NUTRIENT_KEYS) if (totals.missing[k] > 0 || items.length === 0) { total[k] = null; incomplete.push(k); }
  let g = 0, ml = 0;
  for (const p of parts) {
    if (p.amt === null) continue;
    const unit = p.i.basis === "serving" ? null : BASIS_UNIT[p.i.basis];
    if (unit === "g") g += p.amt; else if (unit === "ml") ml += p.amt;
  }
  const servings = y.servings >= 1 ? y.servings : 1;
  return {
    total, incomplete, ingredientGrams: g, ingredientMl: ml,
    perServing: scaleNutrients(total, 1, servings),
    per100g: y.cookedGrams !== null && y.cookedGrams > 0 ? scaleNutrients(total, 100, y.cookedGrams) : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Daily and period summaries

export interface DaySummary {
  date: string;
  totals: NutrientTotals;
  /** You marked the diary complete for this day. Only complete days feed averages and energy balance. */
  complete: boolean;
}

/** Mean per complete day for each nutrient (days without a value for a nutrient are left out of that mean). */
export function averageDays(days: DaySummary[]): { values: Nutrients; days: number } {
  const used = days.filter((d) => d.complete && d.totals.count > 0);
  const values = { ...EMPTY_NUTRIENTS };
  for (const k of NUTRIENT_KEYS) {
    const v = used.filter((d) => d.totals.values[k] !== null && d.totals.missing[k] === 0).map((d) => d.totals.values[k]!);
    values[k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  return { values, days: used.length };
}

export const ENERGY_BALANCE_VERSION = "energy-balance@2";
export const BALANCE_MIN_DAYS = 4;

/**
 * Estimated energy balance (energy-balance@2) = logged intake − wearable expenditure estimate, per day. A day counts
 * only when the diary is marked complete, every entry has calories, and the day is over with an expenditure value.
 * The period figure is the mean over those days and needs ≥ 4 of them (in 7). Both sides are estimates.
 */
export function energyBalanceDays(days: DaySummary[], expenditure: Map<string, number>, today: string) {
  const rows = days.map((d) => {
    const eligible = d.complete && d.date < today && d.totals.count > 0 && d.totals.missing.kcal === 0 && d.totals.values.kcal !== null;
    const out = expenditure.get(d.date) ?? null;
    return { date: d.date, intake: eligible ? d.totals.values.kcal : null, expenditure: out, balance: eligible && out !== null ? d.totals.values.kcal! - out : null };
  });
  const used = rows.filter((r) => r.balance !== null);
  return {
    days: rows,
    mean: used.length >= BALANCE_MIN_DAYS ? used.reduce((a, r) => a + r.balance!, 0) / used.length : null,
    have: used.length,
    need: BALANCE_MIN_DAYS,
  };
}

export interface Targets { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; fibre: number | null }
export const EMPTY_TARGETS: Targets = { kcal: null, protein: null, carbs: null, fat: null, fibre: null };

/**
 * Target adherence over complete days: share of days within ±10 % of the calorie target and share of days at or above
 * the protein target. Null when the target is not set or there are no complete days.
 */
export function adherence(days: DaySummary[], t: Targets) {
  const used = days.filter((d) => d.complete && d.totals.count > 0);
  const kcalDays = used.filter((d) => d.totals.missing.kcal === 0 && d.totals.values.kcal !== null);
  const protDays = used.filter((d) => d.totals.missing.protein === 0 && d.totals.values.protein !== null);
  return {
    kcal: t.kcal && kcalDays.length ? { within: kcalDays.filter((d) => Math.abs(d.totals.values.kcal! - t.kcal!) <= 0.1 * t.kcal!).length, of: kcalDays.length } : null,
    protein: t.protein && protDays.length ? { reached: protDays.filter((d) => d.totals.values.protein! >= t.protein!).length, of: protDays.length } : null,
  };
}

export { hasCoreNutrients };
