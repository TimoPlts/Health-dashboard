/**
 * Nutrient values and their arithmetic (nutrition@1). Pure and platform independent (shared with the future iOS app).
 *
 * Rules:
 * - A value that the label or provider does not give stays `null`. It is never read as 0.
 * - Sums keep track of what was missing: a day total reports how many entries lacked a value, so "1 850 kcal" from
 *   five complete entries is distinguishable from "1 850 kcal, 1 entry without calories".
 * - Energy is kcal. A label that gives only kJ is converted with 1 kcal = 4.184 kJ (EU Regulation 1169/2011, Annex XIV)
 *   and marked as converted by the caller.
 */
export const NUTRIENT_KEYS = ["kcal", "protein", "carbs", "fat", "satFat", "sugars", "fibre", "salt"] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type Nutrients = Record<NutrientKey, number | null>;
export const MACRO_KEYS = ["protein", "carbs", "fat"] as const;

export const NUTRIENT_LABEL: Record<NutrientKey, string> = {
  kcal: "Energy", protein: "Protein", carbs: "Carbohydrates", fat: "Fat", satFat: "Saturated fat", sugars: "Sugars", fibre: "Fibre", salt: "Salt",
};
export const NUTRIENT_UNIT: Record<NutrientKey, "kcal" | "g"> = { kcal: "kcal", protein: "g", carbs: "g", fat: "g", satFat: "g", sugars: "g", fibre: "g", salt: "g" };
/** Upper plausibility bounds per 100 g / 100 ml (pure fat ≈ 900 kcal; anything else ≤ 100 g). */
export const MAX_PER_100: Record<NutrientKey, number> = { kcal: 900, protein: 100, carbs: 100, fat: 100, satFat: 100, sugars: 100, fibre: 100, salt: 100 };

export const KJ_PER_KCAL = 4.184;
export const EMPTY_NUTRIENTS: Nutrients = { kcal: null, protein: null, carbs: null, fat: null, satFat: null, sugars: null, fibre: null, salt: null };

const round = (v: number, d: number) => { const f = 10 ** d; return Math.round(v * f) / f; };

/** Values for `amount` units of something whose values are given per `per` units (e.g. per 100 g). */
export function scaleNutrients(values: Nutrients, amount: number, per = 100): Nutrients {
  const k = amount / per;
  const out = { ...EMPTY_NUTRIENTS };
  for (const key of NUTRIENT_KEYS) { const v = values[key]; out[key] = v === null ? null : v * k; }
  return out;
}

export interface NutrientTotals {
  values: Nutrients;
  /** Entries that had no value for this nutrient (the total covers only the others). */
  missing: Record<NutrientKey, number>;
  count: number;
}

/** Sum of entries. A nutrient with no value in any entry stays null; partial coverage is counted in `missing`. */
export function sumNutrients(list: Nutrients[]): NutrientTotals {
  const values = { ...EMPTY_NUTRIENTS };
  const missing = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>;
  for (const n of list) {
    for (const k of NUTRIENT_KEYS) {
      const v = n[k];
      if (v === null) { missing[k]++; continue; }
      values[k] = (values[k] ?? 0) + v;
    }
  }
  return { values, missing, count: list.length };
}

/** Rounded for display and storage of snapshots: kcal to 1, grams to 0.1 (salt to 0.01). */
export function roundNutrients(n: Nutrients): Nutrients {
  const out = { ...EMPTY_NUTRIENTS };
  for (const k of NUTRIENT_KEYS) { const v = n[k]; out[k] = v === null ? null : round(v, k === "kcal" ? 0 : k === "salt" ? 2 : 1); }
  return out;
}

/** Atwater general factors (FAO 2003, *Food energy – methods of analysis and conversion factors*; EU 1169/2011 Annex XIV). */
export const ATWATER = { protein: 4, carbs: 4, fat: 9, fibre: 2 } as const;

/** Energy implied by the macros, or null when protein, carbohydrate or fat is missing. Fibre counts when present. */
export function energyFromMacros(n: Pick<Nutrients, "protein" | "carbs" | "fat" | "fibre">): number | null {
  if (n.protein === null || n.carbs === null || n.fat === null) return null;
  return n.protein * ATWATER.protein + n.carbs * ATWATER.carbs + n.fat * ATWATER.fat + (n.fibre ?? 0) * ATWATER.fibre;
}

/** Share of energy from protein, carbohydrate and fat (Atwater), or null without all three or with no energy. */
export function macroSplit(n: Pick<Nutrients, "protein" | "carbs" | "fat">): { protein: number; carbs: number; fat: number } | null {
  if (n.protein === null || n.carbs === null || n.fat === null) return null;
  const p = n.protein * 4, c = n.carbs * 4, f = n.fat * 9, t = p + c + f;
  return t > 0 ? { protein: p / t, carbs: c / t, fat: f / t } : null;
}

export type NutrientProblem =
  | { kind: "range"; key: NutrientKey }
  | { kind: "subset"; key: "satFat" | "sugars" }
  | { kind: "mass" }
  | { kind: "energy"; stated: number; implied: number };

/**
 * Plausibility checks for values per 100 g / ml (used for external data and for what you type):
 * - every value within 0 … MAX_PER_100;
 * - saturated fat ≤ fat and sugars ≤ carbohydrates (they are part of them; 0.5 g tolerance for label rounding);
 * - protein + carbohydrate + fat + fibre + salt ≤ 105 g (label rounding tolerance);
 * - stated energy within 15 % + 20 kcal of the Atwater energy of the macros. Labels may use specific factors (polyols,
 *   alcohol, organic acids are not on the label breakdown), so this is a warning, never a correction.
 */
export function nutrientProblems(n: Nutrients): NutrientProblem[] {
  const out: NutrientProblem[] = [];
  for (const k of NUTRIENT_KEYS) { const v = n[k]; if (v !== null && (!Number.isFinite(v) || v < 0 || v > MAX_PER_100[k])) out.push({ kind: "range", key: k }); }
  if (n.satFat !== null && n.fat !== null && n.satFat > n.fat + 0.5) out.push({ kind: "subset", key: "satFat" });
  if (n.sugars !== null && n.carbs !== null && n.sugars > n.carbs + 0.5) out.push({ kind: "subset", key: "sugars" });
  const mass = (n.protein ?? 0) + (n.carbs ?? 0) + (n.fat ?? 0) + (n.fibre ?? 0) + (n.salt ?? 0);
  if (mass > 105) out.push({ kind: "mass" });
  const implied = energyFromMacros(n);
  if (n.kcal !== null && implied !== null && Math.abs(n.kcal - implied) > 0.15 * Math.max(n.kcal, implied) + 20) out.push({ kind: "energy", stated: n.kcal, implied });
  return out;
}

/** True when energy and the three macros are all known (what a food needs to count as "complete"). */
export const hasCoreNutrients = (n: Nutrients) => n.kcal !== null && n.protein !== null && n.carbs !== null && n.fat !== null;

export const problemText = (p: NutrientProblem): string =>
  p.kind === "range" ? `${NUTRIENT_LABEL[p.key]} is outside the possible range per 100 g.`
  : p.kind === "subset" ? `${NUTRIENT_LABEL[p.key]} is higher than ${p.key === "satFat" ? "total fat" : "total carbohydrates"}.`
  : p.kind === "mass" ? "The nutrients add up to more than 100 g per 100 g."
  : `Stated energy (${Math.round(p.stated)} kcal) differs from what the macros imply (${Math.round(p.implied)} kcal).`;
