import { and, desc, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import type { DB } from "../db/client";
import * as t from "../db/schema";
import { parseBarcode, type Barcode } from "@/lib/nutrition/barcode";
import { EMPTY_NUTRIENTS, NUTRIENT_KEYS, hasCoreNutrients, nutrientProblems, type NutrientProblem, type Nutrients } from "@/lib/nutrition/nutrients";
import type { ExternalProduct, Serving } from "@/lib/nutrition/off";
import type { Basis } from "@/lib/nutrition/diary";
import type { FoodProvider, ProviderError } from "./off-client";
import { REFERENCE_SOURCE, isReferenceId, referenceFood, type ReferenceFood } from "@/lib/nutrition/reference";

/**
 * Personal food library and the barcode lookup order (food-lookup@1):
 *   1. your library (saved products, custom foods, linked in-store codes);
 *   2. locally cached provider records (found: 30 days; "not found": 1 day, then asked again);
 *   3. Open Food Facts (rate limited, 8 s timeout);
 *   4. if it is still unknown, you enter it from the packaging (a custom food with that barcode).
 * Provider data that is older than 30 days is still used when the provider cannot be reached, and marked as such.
 */
export const FOUND_TTL_MS = 30 * 86_400_000;
export const NOT_FOUND_TTL_MS = 86_400_000;

/** `generic`: a read-only food from the built-in reference library (reference-foods@1), id `ref:ciqual:<code>`. */
export type FoodKind = "product" | "custom" | "recipe" | "meal" | "generic";
export interface Food {
  id: string; kind: FoodKind; name: string; brand: string | null; basis: Basis; nutrients: Nutrients; servings: Serving[];
  provider: string | null; providerCode: string | null; corrected: string[]; verified: boolean; energyFromKj: boolean;
  imageId: string | null; favourite: boolean; recipe: { cookedGrams: number | null; servings: number } | null; note: string | null;
  barcodes: { code: string; kind: "gtin" | "store_item"; weightEncoded: boolean }[];
  complete: boolean; problems: NutrientProblem[]; updatedAt: number;
  /** Generic foods only: the other-language names, values below quantification, micronutrients. */
  reference?: Pick<ReferenceFood, "names" | "below" | "micro" | "category" | "code">;
}

function genericFood(f: ReferenceFood, favourite: boolean): Food {
  return {
    id: f.id, kind: "generic", name: f.name, brand: null, basis: "100g", nutrients: f.nutrients, servings: [], provider: "ciqual", providerCode: String(f.code),
    corrected: [], verified: false, energyFromKj: false, imageId: null, favourite, recipe: null, note: null, barcodes: [],
    complete: hasCoreNutrients(f.nutrients), problems: [], updatedAt: 0,
    reference: { names: f.names, below: f.below, micro: f.micro, category: f.category, code: f.code },
  };
}
export const genericFavouriteIds = (db: DB) => new Set(db.select({ id: t.genericFavourites.foodId }).from(t.genericFavourites).all().map((r) => r.id));
export const REFERENCE_NOTE = (f: { code: number }) => `Based on ${REFERENCE_SOURCE.name} ${REFERENCE_SOURCE.version}, food ${f.code}.`;

const toFood = (r: typeof t.foods.$inferSelect, barcodes: Food["barcodes"]): Food => ({
  id: r.id, kind: r.kind, name: r.name, brand: r.brand, basis: r.basis, nutrients: { ...EMPTY_NUTRIENTS, ...r.nutrients }, servings: r.servings ?? [],
  provider: r.provider, providerCode: r.providerCode, corrected: r.corrected ?? [], verified: r.verified, energyFromKj: r.energyFromKj,
  imageId: r.imageId, favourite: r.favourite, recipe: r.recipe ?? null, note: r.note, barcodes,
  complete: r.basis === "serving" ? r.nutrients.kcal !== null : hasCoreNutrients({ ...EMPTY_NUTRIENTS, ...r.nutrients }),
  problems: r.basis === "serving" ? [] : nutrientProblems({ ...EMPTY_NUTRIENTS, ...r.nutrients }), updatedAt: r.updatedAt,
});

function barcodesFor(db: DB, ids: string[]) {
  const m = new Map<string, Food["barcodes"]>();
  if (!ids.length) return m;
  for (const b of db.select().from(t.foodBarcodes).where(inArray(t.foodBarcodes.foodId, ids)).all()) {
    m.set(b.foodId, [...(m.get(b.foodId) ?? []), { code: b.code, kind: b.kind, weightEncoded: b.weightEncoded }]);
  }
  return m;
}

export function foodsByIds(db: DB, ids: string[]): Food[] {
  if (!ids.length) return [];
  const refIds = ids.filter(isReferenceId), own = ids.filter((id) => !isReferenceId(id));
  const favs = refIds.length ? genericFavouriteIds(db) : new Set<string>();
  const generic = refIds.flatMap((id) => { const f = referenceFood(id); return f ? [genericFood(f, favs.has(id))] : []; });
  if (!own.length) return generic;
  const rows = db.select().from(t.foods).where(inArray(t.foods.id, own)).all();
  const bc = barcodesFor(db, rows.map((r) => r.id));
  return [...rows.map((r) => toFood(r, bc.get(r.id) ?? [])), ...generic];
}
export const getFood = (db: DB, id: string): Food | null => foodsByIds(db, [id])[0] ?? null;

/** The library food a barcode belongs to: exact code, or for an in-store code its 7-digit item part. */
export function foodForBarcode(db: DB, b: Barcode): { food: Food; weightEncoded: boolean } | null {
  const key = b.restricted && b.item ? b.item : b.code;
  const row = db.select().from(t.foodBarcodes).where(eq(t.foodBarcodes.code, key)).get();
  if (!row) return null;
  const food = getFood(db, row.foodId);
  return food ? { food, weightEncoded: row.weightEncoded } : null;
}

export type LookupOutcome =
  | { status: "invalid" }
  | { status: "library"; barcode: Barcode; food: Food; grams: number | null }
  | { status: "store_item"; barcode: Barcode }
  | { status: "product"; barcode: Barcode; product: ExternalProduct; source: "cache" | "provider"; stale: boolean }
  | { status: "not_found"; barcode: Barcode; source: "cache" | "provider" }
  | { status: "error"; barcode: Barcode; error: ProviderError };

function cached(db: DB, code: string) {
  return db.select().from(t.foodCache).where(and(eq(t.foodCache.provider, "off"), eq(t.foodCache.code, code))).get() ?? null;
}
function putCache(db: DB, code: string, status: "found" | "not_found", record: ExternalProduct | null, now: number) {
  db.insert(t.foodCache).values({ provider: "off", code, status, record: record as never, fetchedAt: now })
    .onConflictDoUpdate({ target: [t.foodCache.provider, t.foodCache.code], set: { status, record: record as never, fetchedAt: now } }).run();
}

export async function lookupBarcode(db: DB, provider: FoodProvider | null, raw: string, opts: { force?: boolean; hint?: Parameters<typeof parseBarcode>[1]; now?: number } = {}): Promise<LookupOutcome> {
  const now = opts.now ?? Date.now();
  const barcode = parseBarcode(raw, opts.hint);
  if (!barcode) return { status: "invalid" };
  const mine = foodForBarcode(db, barcode);
  if (mine) return { status: "library", barcode, food: mine.food, grams: mine.weightEncoded && barcode.variable ? Number(barcode.variable) || null : null };
  // In-store codes are never sent anywhere: no database can know a shop's own numbering.
  if (barcode.restricted) return { status: "store_item", barcode };
  const c = cached(db, barcode.code);
  if (c && !opts.force) {
    if (c.status === "found" && c.record && now - c.fetchedAt < FOUND_TTL_MS) return { status: "product", barcode, product: c.record as unknown as ExternalProduct, source: "cache", stale: false };
    if (c.status === "not_found" && now - c.fetchedAt < NOT_FOUND_TTL_MS) return { status: "not_found", barcode, source: "cache" };
  }
  if (!provider) {
    if (c?.status === "found" && c.record) return { status: "product", barcode, product: c.record as unknown as ExternalProduct, source: "cache", stale: true };
    return { status: "error", barcode, error: "offline" };
  }
  const r = await provider.lookup(barcode.code);
  if (r.status === "found") { putCache(db, barcode.code, "found", r.product, now); return { status: "product", barcode, product: r.product, source: "provider", stale: false }; }
  if (r.status === "not_found") { putCache(db, barcode.code, "not_found", null, now); return { status: "not_found", barcode, source: "provider" }; }
  if (c?.status === "found" && c.record) return { status: "product", barcode, product: c.record as unknown as ExternalProduct, source: "cache", stale: true };
  return { status: "error", barcode, error: r.error };
}

/** A cached provider record by code (for showing a search result before it is saved). */
export function cachedProduct(db: DB, code: string): ExternalProduct | null {
  const c = cached(db, code);
  return c?.status === "found" && c.record ? (c.record as unknown as ExternalProduct) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Writing the library

export interface FoodInput {
  name: string; brand: string | null; basis: Basis; nutrients: Nutrients; servings: Serving[]; note: string | null;
  barcode?: string | null; storeItem?: { item: string; weightEncoded: boolean } | null; verified?: boolean;
}

export type SaveResult = { ok: true; id: string; existing?: boolean } | { ok: false; error: string; conflictId?: string };

function addBarcode(db: DB, foodId: string, code: string, kind: "gtin" | "store_item", weightEncoded: boolean, now: number): SaveResult | null {
  const row = db.select().from(t.foodBarcodes).where(eq(t.foodBarcodes.code, code)).get();
  if (row && row.foodId !== foodId) return { ok: false, error: "This barcode already belongs to another food in your library.", conflictId: row.foodId };
  if (row) db.update(t.foodBarcodes).set({ weightEncoded }).where(eq(t.foodBarcodes.code, code)).run();
  else db.insert(t.foodBarcodes).values({ code, foodId, kind, weightEncoded, createdAt: now }).run();
  return null;
}

/**
 * Save a provider product to your library. Saving the same barcode twice returns the existing food (no duplicates).
 * `overrides` are your corrections at save time; they are recorded in `corrected` and the provider record is kept.
 */
export function saveProduct(db: DB, p: ExternalProduct, opts: { imageId?: string | null; overrides?: Partial<FoodInput>; now?: number } = {}): SaveResult {
  const now = opts.now ?? Date.now();
  const b = parseBarcode(p.code);
  if (!b) return { ok: false, error: "Invalid barcode." };
  const existing = foodForBarcode(db, b);
  if (existing) return { ok: true, id: existing.food.id, existing: true };
  const id = crypto.randomUUID();
  const o = opts.overrides ?? {};
  const corrected = correctedFields(p, o);
  const nutrients = { ...p.nutrients, ...(o.nutrients ?? {}) };
  db.transaction((tx) => {
    tx.insert(t.foods).values({
      id, kind: "product", name: o.name ?? p.name, brand: o.brand !== undefined ? o.brand : p.brand, basis: o.basis ?? p.basis, nutrients,
      servings: o.servings ?? p.servings, provider: p.provider, providerCode: b.code, corrected, verified: o.verified ?? false,
      energyFromKj: p.energyFromKj && !corrected.includes("kcal"), imageId: opts.imageId ?? null, note: o.note ?? null, createdAt: now, updatedAt: now,
    }).run();
    tx.insert(t.foodBarcodes).values({ code: b.code, foodId: id, kind: "gtin", weightEncoded: false, createdAt: now }).run();
  });
  return { ok: true, id };
}

function correctedFields(p: ExternalProduct, o: Partial<FoodInput>): string[] {
  const out: string[] = [];
  if (o.name !== undefined && o.name !== p.name) out.push("name");
  if (o.brand !== undefined && o.brand !== p.brand) out.push("brand");
  if (o.basis !== undefined && o.basis !== p.basis) out.push("basis");
  if (o.servings !== undefined && JSON.stringify(o.servings) !== JSON.stringify(p.servings)) out.push("servings");
  if (o.nutrients) for (const k of NUTRIENT_KEYS) if (k in o.nutrients && o.nutrients[k] !== p.nutrients[k]) out.push(k);
  return out;
}

/** Foods with the same name and brand (case-insensitive), for duplicate warnings. */
export function similarFoods(db: DB, name: string, brand: string | null, exceptId?: string) {
  const rows = db.select({ id: t.foods.id, name: t.foods.name, brand: t.foods.brand }).from(t.foods)
    .where(and(sql`lower(${t.foods.name}) = lower(${name.trim()})`, isNull(t.foods.archivedAt))).all();
  return rows.filter((r) => r.id !== exceptId && (r.brand ?? "").toLowerCase() === (brand ?? "").trim().toLowerCase());
}

/** Create a custom food (typically from the packaging). Values you type are marked as verified. */
export function createCustomFood(db: DB, input: FoodInput, opts: { allowDuplicate?: boolean; now?: number } = {}): SaveResult {
  const now = opts.now ?? Date.now();
  let code: string | null = null;
  if (input.barcode) {
    const b = parseBarcode(input.barcode);
    if (!b) return { ok: false, error: "That barcode is not valid (check digit)." };
    code = b.code;
    const hit = foodForBarcode(db, b);
    if (hit && !b.restricted) return { ok: false, error: "This barcode already belongs to a food in your library.", conflictId: hit.food.id };
  }
  if (!opts.allowDuplicate) {
    const dup = similarFoods(db, input.name, input.brand)[0];
    if (dup) return { ok: false, error: "A food with this name and brand already exists.", conflictId: dup.id };
  }
  const id = crypto.randomUUID();
  let err: SaveResult | null = null;
  try { db.transaction((tx) => {
    tx.insert(t.foods).values({
      id, kind: "custom", name: input.name, brand: input.brand, basis: input.basis, nutrients: input.nutrients, servings: input.servings,
      corrected: [], verified: input.verified ?? true, note: input.note, createdAt: now, updatedAt: now,
    }).run();
    if (code) err = addBarcode(tx as unknown as DB, id, code, "gtin", false, now);
    if (!err && input.storeItem) err = addBarcode(tx as unknown as DB, id, input.storeItem.item, "store_item", input.storeItem.weightEncoded, now);
    if (err) tx.rollback();
  }); } catch (e) { if (!err) throw e; } // rollback() throws to abort the transaction
  return err ?? { ok: true, id };
}

/** Edit a food. For provider products, fields that now differ from the provider record are recorded as corrected. */
export function updateFood(db: DB, id: string, input: FoodInput, now = Date.now()): SaveResult {
  const cur = getFood(db, id);
  if (cur?.kind === "generic") return { ok: false, error: "Generic foods are reference data and cannot be changed. Make a personal copy instead." };
  if (!cur || cur.kind === "recipe" || cur.kind === "meal") return { ok: false, error: "Food not found." };
  let corrected = cur.corrected;
  if (cur.kind === "product" && cur.providerCode) {
    const orig = cachedProduct(db, cur.providerCode);
    if (orig) corrected = correctedFields(orig, input);
    else corrected = [...new Set([...cur.corrected, ...diffFields(cur, input)])];
  }
  let err: SaveResult | null = null;
  try { db.transaction((tx) => {
    tx.update(t.foods).set({
      name: input.name, brand: input.brand, basis: input.basis, nutrients: input.nutrients, servings: input.servings, note: input.note,
      corrected, verified: input.verified ?? cur.verified, energyFromKj: cur.energyFromKj && !corrected.includes("kcal"), updatedAt: now,
    }).where(eq(t.foods.id, id)).run();
    if (input.barcode) {
      const b = parseBarcode(input.barcode);
      if (!b) { err = { ok: false, error: "That barcode is not valid (check digit)." }; tx.rollback(); return; }
      err = addBarcode(tx as unknown as DB, id, b.restricted && b.item ? b.item : b.code, b.restricted ? "store_item" : "gtin", false, now);
    }
    if (!err && input.storeItem) err = addBarcode(tx as unknown as DB, id, input.storeItem.item, "store_item", input.storeItem.weightEncoded, now);
    if (err) tx.rollback();
  }); } catch (e) { if (!err) throw e; } // rollback() throws to abort the transaction
  return err ?? { ok: true, id };
}

function diffFields(cur: Food, input: FoodInput): string[] {
  const out: string[] = [];
  if (input.name !== cur.name) out.push("name");
  if (input.brand !== cur.brand) out.push("brand");
  if (input.basis !== cur.basis) out.push("basis");
  if (JSON.stringify(input.servings) !== JSON.stringify(cur.servings)) out.push("servings");
  for (const k of NUTRIENT_KEYS) if (input.nutrients[k] !== cur.nutrients[k]) out.push(k);
  return out;
}

/**
 * Apply a newer provider record to a saved product: only fields you have not corrected change. Returns the fields
 * that changed. Diary entries are unaffected (they keep their own snapshot).
 */
export function applyProviderUpdate(db: DB, id: string, p: ExternalProduct, now = Date.now()): string[] {
  const cur = getFood(db, id);
  if (!cur || cur.kind !== "product") return [];
  const keep = new Set(cur.corrected);
  const nutrients = { ...cur.nutrients };
  const changed: string[] = [];
  for (const k of NUTRIENT_KEYS) if (!keep.has(k) && nutrients[k] !== p.nutrients[k]) { nutrients[k] = p.nutrients[k]; changed.push(k); }
  const name = keep.has("name") ? cur.name : p.name;
  const brand = keep.has("brand") ? cur.brand : p.brand;
  const servings = keep.has("servings") ? cur.servings : p.servings;
  const basis = keep.has("basis") ? cur.basis : p.basis;
  if (name !== cur.name) changed.push("name");
  if (brand !== cur.brand) changed.push("brand");
  if (basis !== cur.basis) changed.push("basis");
  if (JSON.stringify(servings) !== JSON.stringify(cur.servings)) changed.push("servings");
  if (changed.length) db.update(t.foods).set({ name, brand, basis, servings, nutrients, energyFromKj: p.energyFromKj && !keep.has("kcal"), updatedAt: now }).where(eq(t.foods.id, id)).run();
  return changed;
}

/** Undo your corrections: the food takes the provider's values again. */
export function resetCorrections(db: DB, id: string, now = Date.now()) {
  const cur = getFood(db, id);
  if (!cur?.providerCode) return false;
  const p = cachedProduct(db, cur.providerCode);
  if (!p) return false;
  db.update(t.foods).set({ name: p.name, brand: p.brand, basis: p.basis, servings: p.servings, nutrients: p.nutrients, corrected: [], energyFromKj: p.energyFromKj, updatedAt: now }).where(eq(t.foods.id, id)).run();
  return true;
}

export function setFavourite(db: DB, id: string, favourite: boolean, now = Date.now()) {
  if (isReferenceId(id)) {
    if (!referenceFood(id)) return false;
    if (favourite) db.insert(t.genericFavourites).values({ foodId: id, createdAt: now }).onConflictDoNothing().run();
    else db.delete(t.genericFavourites).where(eq(t.genericFavourites.foodId, id)).run();
    return true;
  }
  return db.update(t.foods).set({ favourite }).where(eq(t.foods.id, id)).run().changes > 0;
}

/**
 * A personal, editable copy of a generic food (the reference data stays unchanged). The copy is a custom food with
 * the same values and a note naming the source; diary entries of the generic food are not affected.
 */
export function copyGenericFood(db: DB, id: string, now = Date.now()): SaveResult {
  const f = referenceFood(id);
  if (!f) return { ok: false, error: "Food not found." };
  return createCustomFood(db, { name: `${f.name} (mine)`.slice(0, 80), brand: null, basis: "100g", nutrients: f.nutrients, servings: [], note: REFERENCE_NOTE(f), verified: false }, { allowDuplicate: true, now });
}

/** Delete a food and its barcodes. Diary entries keep their own snapshot; recipes keep their ingredient snapshot. */
export function deleteFood(db: DB, id: string) {
  if (isReferenceId(id)) return false; // reference data cannot be deleted
  let n = 0;
  db.transaction((tx) => {
    n = tx.delete(t.foods).where(eq(t.foods.id, id)).run().changes;
    tx.delete(t.foodBarcodes).where(eq(t.foodBarcodes.foodId, id)).run();
    tx.delete(t.recipeItems).where(eq(t.recipeItems.recipeId, id)).run();
    tx.update(t.diaryEntries).set({ foodId: null }).where(eq(t.diaryEntries.foodId, id)).run();
    tx.update(t.recipeItems).set({ foodId: null }).where(eq(t.recipeItems.foodId, id)).run();
  });
  return n > 0;
}

export function removeBarcode(db: DB, foodId: string, code: string) {
  return db.delete(t.foodBarcodes).where(and(eq(t.foodBarcodes.foodId, foodId), eq(t.foodBarcodes.code, code))).run().changes > 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Finding foods

/** Search your library by name, brand or barcode (local only; works offline). */
export function searchLibrary(db: DB, q: string, limit = 30): Food[] {
  const s = q.trim();
  if (!s) return [];
  const digits = s.replace(/\s/g, "");
  if (/^\d{8,14}$/.test(digits)) {
    const b = parseBarcode(digits);
    const hit = b ? foodForBarcode(db, b) : null;
    return hit ? [hit.food] : [];
  }
  const words = s.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
  const conds = words.map((w) => { const p = `%${w.replace(/[%_\\]/g, (c) => `\\${c}`)}%`; return or(sql`lower(${t.foods.name}) like ${p} escape '\\'`, sql`lower(coalesce(${t.foods.brand}, '')) like ${p} escape '\\'`)!; });
  const rows = db.select().from(t.foods).where(and(isNull(t.foods.archivedAt), ...conds)).orderBy(desc(t.foods.favourite), desc(t.foods.updatedAt)).limit(limit).all();
  const bc = barcodesFor(db, rows.map((r) => r.id));
  return rows.map((r) => toFood(r, bc.get(r.id) ?? []));
}

/** Provider records cached on this server whose name or brand matches (offline search of products seen before). */
export function searchCache(db: DB, q: string, limit = 15): ExternalProduct[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter((w) => w.length >= 2).slice(0, 5);
  if (!words.length) return [];
  const conds = words.map((w) => like(sql`lower(${t.foodCache.record})`, `%${w.replace(/[%_\\"]/g, "")}%`));
  const rows = db.select().from(t.foodCache).where(and(eq(t.foodCache.status, "found"), ...conds)).limit(limit * 3).all();
  return rows.map((r) => r.record as unknown as ExternalProduct)
    .filter((p) => p && words.every((w) => `${p.name} ${p.brand ?? ""}`.toLowerCase().includes(w))).slice(0, limit);
}

export function favouriteFoods(db: DB, limit = 30): Food[] {
  const rows = db.select().from(t.foods).where(and(eq(t.foods.favourite, true), isNull(t.foods.archivedAt))).orderBy(t.foods.name).limit(limit).all();
  const bc = barcodesFor(db, rows.map((r) => r.id));
  const generic = foodsByIds(db, [...genericFavouriteIds(db)]);
  return [...rows.map((r) => toFood(r, bc.get(r.id) ?? [])), ...generic].sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
}

export interface UsedFood { food: Food; lastQuantity: number; lastUnit: "g" | "ml" | "serving"; lastServingLabel: string | null; lastMeal: string; count: number; lastDate: string }

/**
 * Recently and frequently logged foods with the amount you used last time (so a usual portion is one tap).
 * Frequent = most entries in the last 60 days; recent = most recently logged.
 */
export function usedFoods(db: DB, today: string, opts: { order: "recent" | "frequent"; limit?: number; meal?: string }): UsedFood[] {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10);
  const rows = db.select({ foodId: t.diaryEntries.foodId, n: sql<number>`count(*)`, last: sql<number>`max(${t.diaryEntries.createdAt})` })
    .from(t.diaryEntries).where(and(sql`${t.diaryEntries.foodId} is not null`, sql`${t.diaryEntries.date} >= ${since}`, opts.meal ? eq(t.diaryEntries.meal, opts.meal) : undefined))
    .groupBy(t.diaryEntries.foodId).orderBy(opts.order === "frequent" ? desc(sql`count(*)`) : desc(sql`max(${t.diaryEntries.createdAt})`)).limit(opts.limit ?? 20).all();
  const foods = new Map(foodsByIds(db, rows.map((r) => r.foodId!)).map((f) => [f.id, f]));
  const out: UsedFood[] = [];
  for (const r of rows) {
    const food = foods.get(r.foodId!);
    if (!food) continue;
    const last = db.select().from(t.diaryEntries).where(eq(t.diaryEntries.foodId, r.foodId!)).orderBy(desc(t.diaryEntries.createdAt)).limit(1).get()!;
    out.push({ food, lastQuantity: last.quantity, lastUnit: last.unit, lastServingLabel: last.servingLabel, lastMeal: last.meal, count: r.n, lastDate: last.date });
  }
  return out;
}

export function libraryFoods(db: DB, kinds: Exclude<FoodKind, "generic">[] = ["product", "custom"], limit = 300): Food[] {
  const rows = db.select().from(t.foods).where(and(inArray(t.foods.kind, kinds), isNull(t.foods.archivedAt))).orderBy(t.foods.name).limit(limit).all();
  const bc = barcodesFor(db, rows.map((r) => r.id));
  return rows.map((r) => toFood(r, bc.get(r.id) ?? []));
}

/** Ask the provider again for a saved product (skips the library and cache) and store the answer in the cache. */
export async function refetchProduct(db: DB, provider: FoodProvider | null, code: string, now = Date.now()): Promise<{ status: "found"; product: ExternalProduct } | { status: "not_found" } | { status: "error"; error: ProviderError }> {
  if (!provider) return { status: "error", error: "offline" };
  const r = await provider.lookup(code);
  if (r.status === "found") putCache(db, code, "found", r.product, now);
  return r;
}
