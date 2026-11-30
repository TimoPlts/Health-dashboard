import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "../db/client";
import * as t from "../db/schema";
import { EMPTY_NUTRIENTS, roundNutrients, type Nutrients } from "@/lib/nutrition/nutrients";
import { baseAmount, computeRecipe, entryNutrients, type Basis, type Ingredient, type Unit } from "@/lib/nutrition/diary";
import { getFood, type Food } from "./library";

/**
 * Food diary writes. Every entry stores a snapshot of the food's values (diary@1), so editing, correcting or
 * refreshing a food later never changes what was logged. Recipes are logged as one entry with the recipe's values at
 * that moment; saved meals are expanded into their individual foods.
 */
export type EntryRow = typeof t.diaryEntries.$inferSelect;
export interface Amount { quantity: number; unit: Unit; servingLabel?: string | null }
export type Status = "eaten" | "planned";
type R = { ok: true; id?: string; ids?: string[] } | { ok: false; error: string };

export function resolveServing(food: Pick<Food, "basis" | "servings">, a: Amount): { servingLabel: string | null; servingAmount: number | null } | null {
  if (a.unit !== "serving" || food.basis === "serving") return { servingLabel: a.unit === "serving" ? a.servingLabel ?? null : null, servingAmount: null };
  const s = food.servings.find((x) => x.label === a.servingLabel) ?? food.servings[0];
  return s ? { servingLabel: s.label, servingAmount: s.amount } : null;
}

export const nextSort = (db: DB, date: string, meal: string) =>
  (db.select({ m: sql<number | null>`max(${t.diaryEntries.sort})` }).from(t.diaryEntries).where(and(eq(t.diaryEntries.date, date), eq(t.diaryEntries.meal, meal))).get()?.m ?? -1) + 1;

/** Log a food or recipe from your library. */
export function logFood(db: DB, input: { foodId: string; date: string; meal: string; amount: Amount; status?: Status; timeMs?: number | null }, now = Date.now()): R {
  const food = getFood(db, input.foodId);
  if (!food) return { ok: false, error: "Food not found." };
  if (food.kind === "meal") return logSavedMeal(db, { mealId: food.id, date: input.date, meal: input.meal, factor: input.amount.unit === "serving" ? input.amount.quantity : 1, status: input.status, timeMs: input.timeMs }, now);
  const sv = resolveServing(food, input.amount);
  if (!sv) return { ok: false, error: "This food has no serving size; log it in grams or millilitres." };
  const snap = { basis: food.basis, per: food.nutrients, quantity: input.amount.quantity, unit: input.amount.unit, servingAmount: sv.servingAmount };
  if (baseAmount(snap) === null) return { ok: false, error: food.basis === "100ml" ? "This food is measured in millilitres." : food.basis === "100g" ? "This food is measured in grams." : "This food is logged by serving." };
  const id = crypto.randomUUID();
  db.insert(t.diaryEntries).values({
    id, date: input.date, meal: input.meal, sort: nextSort(db, input.date, input.meal), foodId: food.id, kind: food.kind === "recipe" ? "recipe" : "food",
    name: food.name, brand: food.brand, basis: food.basis, per: food.nutrients, quantity: input.amount.quantity, unit: input.amount.unit,
    servingLabel: sv.servingLabel, servingAmount: sv.servingAmount, status: input.status ?? "eaten", timeMs: input.timeMs ?? null, createdAt: now, updatedAt: now,
  }).run();
  return { ok: true, id };
}

/** Quick entry: calories and optionally macros, without a food. */
export function logQuick(db: DB, input: { date: string; meal: string; name: string | null; values: Nutrients; status?: Status; timeMs?: number | null }, now = Date.now()): R {
  if (input.values.kcal === null) return { ok: false, error: "Enter at least the calories." };
  const id = crypto.randomUUID();
  db.insert(t.diaryEntries).values({
    id, date: input.date, meal: input.meal, sort: nextSort(db, input.date, input.meal), foodId: null, kind: "quick", name: input.name?.trim() || "Quick entry",
    brand: null, basis: "serving", per: { ...EMPTY_NUTRIENTS, ...input.values }, quantity: 1, unit: "serving", servingLabel: null, servingAmount: null,
    status: input.status ?? "eaten", timeMs: input.timeMs ?? null, createdAt: now, updatedAt: now,
  }).run();
  return { ok: true, id };
}

/** Edit an entry: amount, meal, date, eaten/planned, time. The value snapshot is kept (only the amount scales it). */
export function updateEntry(db: DB, id: string, patch: { amount?: Amount; meal?: string; date?: string; status?: Status; timeMs?: number | null; values?: Nutrients; name?: string }, now = Date.now()): R {
  const cur = db.select().from(t.diaryEntries).where(eq(t.diaryEntries.id, id)).get();
  if (!cur) return { ok: false, error: "Entry not found." };
  const set: Partial<EntryRow> = { updatedAt: now };
  if (patch.amount) {
    let servingAmount = cur.servingAmount, servingLabel = cur.servingLabel;
    if (patch.amount.unit === "serving" && cur.basis !== "serving") {
      // Serving sizes come from the food if it still exists, else the one stored with the entry.
      const food = cur.foodId ? getFood(db, cur.foodId) : null;
      const s = food?.servings.find((x) => x.label === patch.amount!.servingLabel) ?? (servingAmount ? { label: servingLabel ?? "serving", amount: servingAmount } : food?.servings[0]);
      if (!s) return { ok: false, error: "No serving size known for this food." };
      servingAmount = s.amount; servingLabel = s.label;
    } else if (patch.amount.unit !== "serving") { servingLabel = null; }
    if (baseAmount({ basis: cur.basis, quantity: patch.amount.quantity, unit: patch.amount.unit, servingAmount }) === null) return { ok: false, error: "That unit does not fit this food." };
    Object.assign(set, { quantity: patch.amount.quantity, unit: patch.amount.unit, servingAmount, servingLabel });
  }
  if (patch.meal) set.meal = patch.meal;
  if (patch.date) set.date = patch.date;
  if ((patch.meal && patch.meal !== cur.meal) || (patch.date && patch.date !== cur.date)) set.sort = nextSort(db, patch.date ?? cur.date, patch.meal ?? cur.meal);
  if (patch.status) set.status = patch.status;
  if (patch.timeMs !== undefined) set.timeMs = patch.timeMs;
  if (cur.kind === "quick" && patch.values) { if (patch.values.kcal === null) return { ok: false, error: "Enter at least the calories." }; set.per = patch.values; }
  if (cur.kind === "quick" && patch.name !== undefined) set.name = patch.name.trim() || "Quick entry";
  db.update(t.diaryEntries).set(set).where(eq(t.diaryEntries.id, id)).run();
  return { ok: true, id };
}

export function deleteEntries(db: DB, ids: string[]) {
  if (!ids.length) return 0;
  return db.delete(t.diaryEntries).where(inArray(t.diaryEntries.id, ids)).run().changes;
}

/** Copy entries (with their snapshots) to another day / meal. Copies are logged as `status` (default: as they were). */
export function copyEntries(db: DB, ids: string[], to: { date: string; meal?: string; status?: Status }, now = Date.now()): R {
  if (!ids.length) return { ok: true, ids: [] };
  const rows = db.select().from(t.diaryEntries).where(inArray(t.diaryEntries.id, ids)).orderBy(asc(t.diaryEntries.meal), asc(t.diaryEntries.sort)).all();
  const out: string[] = [];
  db.transaction((tx) => {
    for (const r of rows) {
      const id = crypto.randomUUID();
      const meal = to.meal ?? r.meal;
      tx.insert(t.diaryEntries).values({ ...r, id, date: to.date, meal, sort: nextSort(tx as unknown as DB, to.date, meal), status: to.status ?? r.status, timeMs: null, createdAt: now, updatedAt: now }).run();
      out.push(id);
    }
  });
  return { ok: true, ids: out };
}

export const entriesFor = (db: DB, date: string, meal?: string) =>
  db.select().from(t.diaryEntries).where(and(eq(t.diaryEntries.date, date), meal ? eq(t.diaryEntries.meal, meal) : undefined)).orderBy(asc(t.diaryEntries.sort), asc(t.diaryEntries.createdAt)).all();

export const entriesBetween = (db: DB, from: string, to: string) =>
  db.select().from(t.diaryEntries).where(and(gte(t.diaryEntries.date, from), lte(t.diaryEntries.date, to))).orderBy(asc(t.diaryEntries.date), asc(t.diaryEntries.sort)).all();

export function setDayComplete(db: DB, date: string, complete: boolean, now = Date.now()) {
  db.insert(t.diaryDays).values({ date, complete, updatedAt: now }).onConflictDoUpdate({ target: t.diaryDays.date, set: { complete, updatedAt: now } }).run();
}
export function completeDays(db: DB, from: string, to: string): Set<string> {
  return new Set(db.select({ d: t.diaryDays.date }).from(t.diaryDays).where(and(gte(t.diaryDays.date, from), lte(t.diaryDays.date, to), eq(t.diaryDays.complete, true))).all().map((r) => r.d));
}

// ---------------------------------------------------------------------------------------------------------------
// Recipes and saved meals

export interface RecipeInput {
  kind: "recipe" | "meal";
  name: string;
  note: string | null;
  /** Recipes: finished weight in g (optional) and number of servings. Meals: ignored. */
  cookedGrams: number | null;
  servings: number;
  items: { foodId: string; amount: Amount }[];
}

function ingredientRows(db: DB, items: RecipeInput["items"]) {
  const out: (Omit<typeof t.recipeItems.$inferInsert, "recipeId" | "idx">)[] = [];
  for (const it of items) {
    const f = getFood(db, it.foodId);
    if (!f || f.kind === "meal") return { error: "An ingredient was not found." };
    const sv = resolveServing(f, it.amount);
    if (!sv) return { error: `${f.name} has no serving size; use grams or millilitres.` };
    if (baseAmount({ basis: f.basis, quantity: it.amount.quantity, unit: it.amount.unit, servingAmount: sv.servingAmount }) === null) return { error: `Check the unit for ${f.name}.` };
    out.push({ foodId: f.id, name: f.name, basis: f.basis, per: f.nutrients, quantity: it.amount.quantity, unit: it.amount.unit, servingLabel: sv.servingLabel, servingAmount: sv.servingAmount });
  }
  return { rows: out };
}

/** Values a recipe food carries: per 100 g of the finished dish with a cooked weight, else per serving. */
function recipeFoodValues(rows: { basis: Basis; per: Nutrients; quantity: number; unit: Unit; servingAmount: number | null; name: string }[], input: Pick<RecipeInput, "kind" | "cookedGrams" | "servings">) {
  const ing: Ingredient[] = rows.map((r) => ({ name: r.name, basis: r.basis, per: r.per, quantity: r.quantity, unit: r.unit, servingAmount: r.servingAmount }));
  const servings = input.kind === "meal" ? 1 : Math.max(1, input.servings);
  const res = computeRecipe(ing, { cookedGrams: input.kind === "recipe" ? input.cookedGrams : null, servings });
  if (res.per100g && input.cookedGrams) {
    return { basis: "100g" as const, nutrients: roundNutrients(res.per100g), servings: [{ label: servings === 1 ? "whole recipe" : "1 serving", amount: Math.round((input.cookedGrams / servings) * 10) / 10 }], result: res };
  }
  return { basis: "serving" as const, nutrients: roundNutrients(res.perServing), servings: [], result: res };
}

export function saveRecipe(db: DB, input: RecipeInput, id?: string, now = Date.now()): R & { incomplete?: string[] } {
  if (!input.items.length) return { ok: false, error: "Add at least one ingredient." };
  const ing = ingredientRows(db, input.items);
  if ("error" in ing) return { ok: false, error: ing.error! };
  const v = recipeFoodValues(ing.rows as never, input);
  const rid = id ?? crypto.randomUUID();
  if (id) {
    const cur = getFood(db, id);
    if (!cur || (cur.kind !== "recipe" && cur.kind !== "meal")) return { ok: false, error: "Recipe not found." };
  }
  db.transaction((tx) => {
    const values = {
      kind: input.kind, name: input.name, brand: null, basis: v.basis, nutrients: v.nutrients, servings: v.servings, note: input.note,
      recipe: { cookedGrams: input.kind === "recipe" ? input.cookedGrams : null, servings: input.kind === "meal" ? 1 : Math.max(1, input.servings) }, updatedAt: now,
    };
    if (id) tx.update(t.foods).set(values).where(eq(t.foods.id, id)).run();
    else tx.insert(t.foods).values({ id: rid, ...values, corrected: [], verified: false, createdAt: now }).run();
    tx.delete(t.recipeItems).where(eq(t.recipeItems.recipeId, rid)).run();
    ing.rows.forEach((r, idx) => tx.insert(t.recipeItems).values({ ...r, recipeId: rid, idx } as never).run());
  });
  return { ok: true, id: rid, incomplete: v.result.incomplete };
}

export function recipeItemsOf(db: DB, id: string) {
  return db.select().from(t.recipeItems).where(eq(t.recipeItems.recipeId, id)).orderBy(asc(t.recipeItems.idx)).all();
}

/** Copy a recipe or meal (with its ingredient snapshots) under a new name. */
export function duplicateRecipe(db: DB, id: string, now = Date.now()): R {
  const cur = getFood(db, id);
  if (!cur || (cur.kind !== "recipe" && cur.kind !== "meal")) return { ok: false, error: "Recipe not found." };
  const nid = crypto.randomUUID();
  const items = recipeItemsOf(db, id);
  db.transaction((tx) => {
    tx.insert(t.foods).values({ id: nid, kind: cur.kind as "recipe" | "meal", name: `${cur.name} (copy)`.slice(0, 80), brand: null, basis: cur.basis, nutrients: cur.nutrients, servings: cur.servings, corrected: [], recipe: cur.recipe, note: cur.note, createdAt: now, updatedAt: now }).run();
    for (const it of items) tx.insert(t.recipeItems).values({ ...it, recipeId: nid }).run();
  });
  return { ok: true, id: nid };
}

/** Log a saved meal: each of its foods becomes its own diary entry (amounts × factor), so you can still edit one. */
export function logSavedMeal(db: DB, input: { mealId: string; date: string; meal: string; factor?: number; status?: Status; timeMs?: number | null }, now = Date.now()): R {
  const items = recipeItemsOf(db, input.mealId);
  if (!items.length) return { ok: false, error: "This meal has no foods." };
  const k = input.factor && input.factor > 0 ? input.factor : 1;
  const ids: string[] = [];
  db.transaction((tx) => {
    for (const it of items) {
      const id = crypto.randomUUID();
      tx.insert(t.diaryEntries).values({
        id, date: input.date, meal: input.meal, sort: nextSort(tx as unknown as DB, input.date, input.meal), foodId: it.foodId, kind: "food", name: it.name, brand: it.foodId ? getFood(db, it.foodId)?.brand ?? null : null,
        basis: it.basis, per: it.per, quantity: Math.round(it.quantity * k * 10) / 10, unit: it.unit, servingLabel: it.servingLabel, servingAmount: it.servingAmount,
        status: input.status ?? "eaten", timeMs: input.timeMs ?? null, createdAt: now, updatedAt: now,
      }).run();
      ids.push(id);
    }
  });
  return { ok: true, ids };
}

/** Nutrients of a stored entry (from its snapshot). */
export const nutrientsOf = (e: Pick<EntryRow, "basis" | "per" | "quantity" | "unit" | "servingAmount">) => entryNutrients({ basis: e.basis, per: { ...EMPTY_NUTRIENTS, ...e.per }, quantity: e.quantity, unit: e.unit, servingAmount: e.servingAmount });

// ---------------------------------------------------------------------------------------------------------------
// Water

export function addWater(db: DB, date: string, ml: number, now = Date.now()) {
  const id = crypto.randomUUID();
  db.insert(t.waterEntries).values({ id, date, ml, tMs: now }).run();
  return id;
}
export const deleteWater = (db: DB, id: string) => db.delete(t.waterEntries).where(eq(t.waterEntries.id, id)).run().changes > 0;
export const waterFor = (db: DB, date: string) => db.select().from(t.waterEntries).where(eq(t.waterEntries.date, date)).orderBy(asc(t.waterEntries.tMs)).all();
export function waterBetween(db: DB, from: string, to: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of db.select({ d: t.waterEntries.date, ml: sql<number>`sum(${t.waterEntries.ml})` }).from(t.waterEntries).where(and(gte(t.waterEntries.date, from), lte(t.waterEntries.date, to))).groupBy(t.waterEntries.date).all()) m.set(r.d, r.ml);
  return m;
}
