/**
 * Offline generic food library (reference-foods@1): a curated selection of the ANSES CIQUAL 2025 table, built by
 * scripts/food-reference/build.ts and shipped as JSON, so it works without a network and on the future iPhone app.
 * Reference foods are read-only. Their id is `ref:ciqual:<code>`; diary entries, recipes and routines store a value
 * snapshot like any other food. A personal copy is an ordinary custom food. Details: docs/FOOD_REFERENCE.md.
 */
import data from "./reference/ciqual.json";
import { EMPTY_NUTRIENTS, type NutrientKey, type Nutrients } from "./nutrients";

export type ReferenceCategory = (typeof data.foods)[number]["cat"];
export interface ReferenceFood {
  id: string;
  code: number;
  category: string;
  name: string;
  names: { nl: string; en: string; fr: string };
  aliases: string[];
  /** Per 100 g of edible portion (CIQUAL's basis), unchanged. null = not analysed (unknown, never 0). */
  nutrients: Nutrients;
  /** Values below the limit of quantification ("traces", "< 0.5"), counted as 0 in totals. */
  below: Partial<Record<NutrientKey, string>>;
  micro: Partial<Record<keyof typeof data.source.microUnits, number>>;
}

export const REFERENCE_SOURCE = data.source;
export const REFERENCE_PREFIX = "ref:ciqual:";
export const isReferenceId = (id: string | null | undefined): id is string => typeof id === "string" && id.startsWith(REFERENCE_PREFIX);

export const REFERENCE_FOODS: readonly ReferenceFood[] = data.foods.map((f) => ({
  id: `${REFERENCE_PREFIX}${f.code}`, code: f.code, category: f.cat, name: f.nl, names: { nl: f.nl, en: f.en, fr: f.fr }, aliases: f.aliases,
  nutrients: { ...EMPTY_NUTRIENTS, ...(f.nutrients as Partial<Nutrients>) }, below: ("below" in f ? f.below : {}) as ReferenceFood["below"], micro: f.micro as ReferenceFood["micro"],
}));
const BY_ID = new Map(REFERENCE_FOODS.map((f) => [f.id, f]));
export const referenceFood = (id: string): ReferenceFood | null => BY_ID.get(id) ?? null;

export const MICRO_LABEL: Record<keyof typeof data.source.microUnits, string> = {
  sodium: "Sodium", potassium: "Potassium", calcium: "Calcium", magnesium: "Magnesium", iron: "Iron", zinc: "Zinc", vitaminC: "Vitamin C",
  vitaminD: "Vitamin D", vitaminB12: "Vitamin B12", folate: "Folate", cholesterol: "Cholesterol", water: "Water",
};
export const MICRO_UNIT = data.source.microUnits as Record<keyof typeof data.source.microUnits, string>;
