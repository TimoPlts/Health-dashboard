import { and, gte, isNull, sql } from "drizzle-orm";
import type { DB } from "../db/client";
import * as t from "../db/schema";
import { parseBarcode } from "@/lib/nutrition/barcode";
import { rankFoods, type Candidate, type ResultKind } from "@/lib/nutrition/search";
import { REFERENCE_FOODS } from "@/lib/nutrition/reference";
import type { ExternalProduct } from "@/lib/nutrition/off";
import type { Unit } from "@/lib/nutrition/diary";
import { foodForBarcode, foodsByIds, genericFavouriteIds, searchCache, type Food } from "./library";

/**
 * Unified local food search (food-search@1): your foods, generic foods, recipes, saved meals and products seen
 * before, ranked by src/lib/nutrition/search.ts with your own usage. Everything is local and answers instantly;
 * Open Food Facts is only asked when you request it (the search API's `remote` flag).
 */
export interface Amount { quantity: number; unit: Unit; servingLabel: string | null }
export interface Usage { count: number; lastDate: string; last: Amount; usual: Amount & { times: number } }

/** How you used each food in the last 90 days: times, last date, last amount and the amount you use most. */
export function usageStats(db: DB, today: string): Map<string, Usage> {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
  const rows = db.select({
    foodId: t.diaryEntries.foodId, quantity: t.diaryEntries.quantity, unit: t.diaryEntries.unit, servingLabel: t.diaryEntries.servingLabel,
    n: sql<number>`count(*)`, lastDate: sql<string>`max(${t.diaryEntries.date})`, lastAt: sql<number>`max(${t.diaryEntries.createdAt})`,
  }).from(t.diaryEntries).where(and(sql`${t.diaryEntries.foodId} is not null`, gte(t.diaryEntries.date, since)))
    .groupBy(t.diaryEntries.foodId, t.diaryEntries.quantity, t.diaryEntries.unit, t.diaryEntries.servingLabel).all();
  const out = new Map<string, Usage & { lastAt: number; usualAt: number }>();
  for (const r of rows) {
    const amount = { quantity: r.quantity, unit: r.unit, servingLabel: r.servingLabel };
    const u = out.get(r.foodId!);
    if (!u) { out.set(r.foodId!, { count: r.n, lastDate: r.lastDate, last: amount, lastAt: r.lastAt, usual: { ...amount, times: r.n }, usualAt: r.lastAt }); continue; }
    u.count += r.n;
    if (r.lastDate > u.lastDate) u.lastDate = r.lastDate;
    if (r.lastAt > u.lastAt) { u.last = amount; u.lastAt = r.lastAt; }
    if (r.n > u.usual.times || (r.n === u.usual.times && r.lastAt > u.usualAt)) { u.usual = { ...amount, times: r.n }; u.usualAt = r.lastAt; }
  }
  return out;
}

export interface SearchResult {
  kind: ResultKind;
  /** Food id (library or `ref:ciqual:…`), or the barcode for a product seen before but not saved. */
  id: string;
  name: string;
  brand: string | null;
  food: Food | null;
  product: ExternalProduct | null;
  usage: Usage | null;
}

const kindOf = (f: Food): ResultKind => (f.kind === "custom" ? "personal" : f.kind);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Search everything local. A barcode returns the food it belongs to (library first). */
export function searchFoods(db: DB, q: string, today: string, limit = 30): SearchResult[] {
  const s = q.trim();
  if (!s) return [];
  const usage = usageStats(db, today);
  const digits = s.replace(/\s/g, "");
  if (/^\d{8,14}$/.test(digits)) {
    const b = parseBarcode(digits);
    const hit = b ? foodForBarcode(db, b) : null;
    return hit ? [{ kind: kindOf(hit.food), id: hit.food.id, name: hit.food.name, brand: hit.food.brand, food: hit.food, product: null, usage: usage.get(hit.food.id) ?? null }] : [];
  }
  type C = Candidate & { food: Food | null; product: ExternalProduct | null };
  const use = (id: string) => { const u = usage.get(id); return u ? { count: u.count, daysAgo: daysBetween(u.lastDate, today) } : null; };
  const own = db.select({ id: t.foods.id }).from(t.foods).where(isNull(t.foods.archivedAt)).all().map((r) => r.id);
  const library = foodsByIds(db, own);
  const favs = genericFavouriteIds(db);
  const candidates: C[] = library.map((f) => ({ key: f.id, kind: kindOf(f), name: f.name, brand: f.brand, favourite: f.favourite, usage: use(f.id), food: f, product: null }));
  for (const f of REFERENCE_FOODS) {
    candidates.push({ key: f.id, kind: "generic", name: f.name, aliases: [f.names.en, f.names.fr, ...f.aliases], favourite: favs.has(f.id), usage: use(f.id), food: null, product: null });
  }
  const saved = new Set(library.flatMap((f) => f.barcodes.map((b) => b.code)));
  for (const p of searchCache(db, s, 40)) if (!saved.has(p.code)) candidates.push({ key: p.code, kind: "cached", name: p.name, brand: p.brand, food: null, product: p });
  const ranked = rankFoods(s, candidates, limit);
  const generic = new Map(foodsByIds(db, ranked.filter((r) => r.item.kind === "generic").map((r) => r.item.key)).map((f) => [f.id, f]));
  return ranked.map(({ item }) => ({
    kind: item.kind, id: item.key, name: item.name, brand: item.brand ?? null, food: item.food ?? generic.get(item.key) ?? null, product: item.product, usage: usage.get(item.key) ?? null,
  }));
}
