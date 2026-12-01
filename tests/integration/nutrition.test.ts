import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase, type DB } from "@/server/db/client";
import {
  applyProviderUpdate, cachedProduct, createCustomFood, deleteFood, getFood, lookupBarcode, refetchProduct, resetCorrections, saveProduct, searchCache, searchLibrary,
  setFavourite, similarFoods, updateFood, usedFoods, FOUND_TTL_MS, NOT_FOUND_TTL_MS, type FoodInput,
} from "@/server/food/library";
import { copyEntries, entriesFor, logFood, logQuick, logSavedMeal, nutrientsOf, saveRecipe, setDayComplete, updateEntry, addWater, duplicateRecipe } from "@/server/food/diary";
import { createOffProvider, type FoodProvider } from "@/server/food/off-client";
import { DEMO_CODES, DEMO_PRODUCTS, demoFoodProvider } from "@/server/food/demo-provider";
import { fetchProductImage, getImage } from "@/server/food/images";
import { nutritionDay, nutritionHistory, intakeByDay } from "@/server/analytics/nutrition";
import { createBackup, verifyBackup } from "@/server/data/backup";
import { exportAll } from "@/server/data/export";
import { deleteAllData } from "@/server/data/delete";
import { checkDigit } from "@/lib/nutrition/barcode";
import { EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";
import { writeBatch } from "@/server/store";
import { emptyBatch } from "@/server/providers/google/normalize";

// Windows-only plumbing (database files, drizzle's file migrator, file backups): skipped in the PWA parity run.
const WINDOWS_ONLY = !!process.env.BASELINE_PWA_PARITY;

// FICTIONAL data only (demo provider products, unassigned GS1 prefix). No network: every provider is a fake.
const TODAY = "2026-03-20", TZ = "Europe/Brussels";
const NOW = Date.parse("2026-03-20T12:00:00Z");
let db: DB, home: string;
beforeEach(() => { db = openDatabase(":memory:"); home = mkdtempSync(path.join(os.tmpdir(), "baseline-nutrition-")); });
afterEach(() => rmSync(home, { recursive: true, force: true }));

const counting = (inner: FoodProvider = demoFoodProvider) => {
  const calls: string[] = [];
  const p: FoodProvider = { name: "test", lookup: async (c) => { calls.push(c); return inner.lookup(c); }, search: inner.search };
  return { p, calls };
};
const gtin = (body: string) => `${body}${checkDigit(body)}`;
const custom = (o: Partial<FoodInput> = {}): FoodInput => ({ name: "Overnight oats", brand: null, basis: "100g", nutrients: { ...EMPTY_NUTRIENTS, kcal: 150, protein: 6, carbs: 22, fat: 4 }, servings: [{ label: "1 jar", amount: 250 }], note: null, ...o });

describe("barcode lookup order: library → cache → provider", () => {
  it("asks the provider once, then answers from the cache, then from the library once saved", async () => {
    const { p, calls } = counting();
    const a = await lookupBarcode(db, p, DEMO_CODES.skyr, { now: NOW });
    expect(a).toMatchObject({ status: "product", source: "provider" });
    const b = await lookupBarcode(db, p, DEMO_CODES.skyr, { now: NOW + 1000 });
    expect(b).toMatchObject({ status: "product", source: "cache", stale: false });
    expect(calls).toHaveLength(1);
    const saved = saveProduct(db, cachedProduct(db, DEMO_CODES.skyr)!, { now: NOW });
    expect(saved.ok).toBe(true);
    const c = await lookupBarcode(db, p, DEMO_CODES.skyr, { now: NOW + FOUND_TTL_MS * 2 });
    expect(c).toMatchObject({ status: "library" });
    expect(calls).toHaveLength(1); // saved products never need the network again
  });
  it("caches 'not found' for a day, and a forced retry asks again", async () => {
    const { p, calls } = counting();
    expect(await lookupBarcode(db, p, DEMO_CODES.missing, { now: NOW })).toMatchObject({ status: "not_found", source: "provider" });
    expect(await lookupBarcode(db, p, DEMO_CODES.missing, { now: NOW + 1000 })).toMatchObject({ status: "not_found", source: "cache" });
    await lookupBarcode(db, p, DEMO_CODES.missing, { now: NOW + 2000, force: true });
    await lookupBarcode(db, p, DEMO_CODES.missing, { now: NOW + NOT_FOUND_TTL_MS + 3000 });
    expect(calls).toHaveLength(3);
  });
  it("provider down: an expired cached record is used and marked stale; otherwise an error, never a fake product", async () => {
    const { p } = counting();
    await lookupBarcode(db, p, DEMO_CODES.oats, { now: NOW });
    const down: FoodProvider = { name: "down", lookup: async () => ({ status: "error", error: "unavailable" }), search: async () => ({ status: "error", error: "unavailable" }) };
    expect(await lookupBarcode(db, down, DEMO_CODES.oats, { now: NOW + FOUND_TTL_MS + 1 })).toMatchObject({ status: "product", stale: true });
    expect(await lookupBarcode(db, down, DEMO_CODES.bread, { now: NOW })).toMatchObject({ status: "error", error: "unavailable" });
    expect(await lookupBarcode(db, null, DEMO_CODES.bread, { now: NOW })).toMatchObject({ status: "error", error: "offline" });
  });
  it("invalid codes and in-store (prefix 2) codes are never sent to the provider", async () => {
    const { p, calls } = counting();
    expect(await lookupBarcode(db, p, "12345")).toEqual({ status: "invalid" });
    const store = gtin("212345601250");
    expect(await lookupBarcode(db, p, store)).toMatchObject({ status: "store_item", barcode: { item: "2123456" } });
    expect(calls).toHaveLength(0);
    // Link the item part to a food once; later codes with a different weight resolve to it, with the grams.
    const r = createCustomFood(db, custom({ name: "Butcher minced beef", storeItem: { item: "2123456", weightEncoded: true } }));
    expect(r.ok).toBe(true);
    const again = await lookupBarcode(db, p, gtin("212345600480"));
    expect(again).toMatchObject({ status: "library", grams: 480 });
    expect(calls).toHaveLength(0);
  });
});

describe("Open Food Facts client (mocked HTTP)", () => {
  const offJson = (code: string) => ({ status: 1, product: { code, product_name: "Demo bar", brands: "Demo", nutriments: { "energy-kcal_100g": 400, proteins_100g: 30, carbohydrates_100g: 40, fat_100g: 12 } } });
  it("sends only the barcode with an identifying User-Agent, and handles 404, 429, 5xx, timeouts and junk", async () => {
    const seen: { url: string; ua: string | null }[] = [];
    const responses: (() => Response)[] = [
      () => new Response(JSON.stringify(offJson("0000000001018")), { status: 200 }),
      () => new Response(JSON.stringify({ status: 0, status_verbose: "product not found" }), { status: 404 }),
      () => new Response("slow down", { status: 429 }),
      () => new Response("oops", { status: 503 }),
      () => new Response("<html>not json", { status: 200 }),
    ];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      seen.push({ url, ua: new Headers(init?.headers).get("user-agent") });
      const next = responses.shift();
      if (!next) throw new TypeError("network down");
      return next();
    }) as unknown as typeof fetch;
    const off = createOffProvider({ version: "0.8.0", fetchImpl });
    expect(await off.lookup("0000000001018")).toMatchObject({ status: "found", product: { name: "Demo bar", nutrients: { kcal: 400 } } });
    expect(await off.lookup("0000000001025")).toEqual({ status: "not_found" });
    expect(await off.lookup("0000000001032")).toEqual({ status: "error", error: "rate_limited" });
    expect(await off.lookup("0000000001049")).toEqual({ status: "error", error: "unavailable" });
    expect(await off.lookup("0000000001056")).toEqual({ status: "error", error: "unavailable" });
    expect(await off.lookup("0000000001063")).toEqual({ status: "error", error: "offline" });
    expect(seen[0]!.url).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/0000000001018\.json\?fields=/);
    expect(seen.every((s) => s.ua === "Baseline/0.8.0 (self-hosted personal app)")).toBe(true);
  });
  it("stops at 10 product reads per minute without calling the network", async () => {
    let n = 0;
    const fetchImpl = (async () => { n++; return new Response(JSON.stringify({ status: 0 }), { status: 404 }); }) as unknown as typeof fetch;
    const off = createOffProvider({ version: "0.8.0", fetchImpl, now: () => NOW });
    const results = [];
    for (let i = 0; i < 12; i++) results.push((await off.lookup(`00000000010${String(i).padStart(2, "0")}`)).status);
    expect(n).toBe(10);
    expect(results.slice(-2)).toEqual(["error", "error"]);
  });
  it("search strips query syntax and filters to Belgium by default", async () => {
    let url = "";
    const fetchImpl = (async (u: string) => { url = u; return new Response(JSON.stringify({ hits: [{ code: "0000000001018", product_name: "Skyr", brands: ["xx:Demo"] }] }), { status: 200 }); }) as unknown as typeof fetch;
    const off = createOffProvider({ version: "0.8.0", fetchImpl });
    expect(await off.search('skyr" OR brands:(x)', "belgium")).toEqual({ status: "ok", hits: [{ code: "0000000001018", name: "Skyr", brand: "Demo", quantity: null }] });
    const q = new URL(url).searchParams.get("q")!;
    expect(q).toBe('skyr OR brands x countries:"en:belgium"');
  });
  it("images: only the OFF image host, size-capped, magic bytes checked", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    let calls = 0;
    const ok = (async () => { calls++; return new Response(jpeg, { status: 200, headers: { "content-type": "image/jpeg" } }); }) as unknown as typeof fetch;
    const html = (async () => new Response("<svg onload=alert(1)>", { status: 200, headers: { "content-type": "image/jpeg" } })) as unknown as typeof fetch;
    expect(await fetchProductImage(db, "https://evil.example/images/products/1/a.jpg", "ua", ok)).toBeNull();
    expect(calls).toBe(0);
    const id = await fetchProductImage(db, "https://images.openfoodfacts.org/images/products/000/000/000/1018/front_nl.3.200.jpg", "ua", ok);
    expect(getImage(db, id!)?.mime).toBe("image/jpeg");
    expect(await fetchProductImage(db, "https://images.openfoodfacts.org/images/products/000/000/000/1025/front_nl.3.200.jpg", "ua", html)).toBeNull();
  });
});

describe("personal food library", () => {
  it("prevents duplicate barcodes and warns about same name + brand", () => {
    const code = gtin("000000002001");
    expect(createCustomFood(db, custom({ barcode: code })).ok).toBe(true);
    const dup = createCustomFood(db, custom({ name: "Other", barcode: code }));
    expect(dup).toMatchObject({ ok: false });
    const same = createCustomFood(db, custom());
    expect(same).toMatchObject({ ok: false, error: expect.stringMatching(/already exists/) });
    expect(createCustomFood(db, custom(), { allowDuplicate: true }).ok).toBe(true);
    expect(similarFoods(db, "overnight OATS", null)).toHaveLength(2);
    expect(createCustomFood(db, custom({ name: "Typo", barcode: "1234567890123" }))).toMatchObject({ ok: false, error: expect.stringMatching(/not valid/) });
    // Saving the same product twice returns the existing food.
    const p = DEMO_PRODUCTS[0]!;
    const a = saveProduct(db, p), b = saveProduct(db, p);
    expect(b).toMatchObject({ ok: true, existing: true, id: (a as { id: string }).id });
  });
  it("search by name, brand or barcode works offline (library and cached products)", async () => {
    const p = DEMO_PRODUCTS.find((x) => x.code === DEMO_CODES.bread)!;
    saveProduct(db, p);
    expect(searchLibrary(db, "wholegrain")[0]!.name).toBe("Wholegrain bread");
    expect(searchLibrary(db, "demo bakery")).toHaveLength(1);
    expect(searchLibrary(db, DEMO_CODES.bread)).toHaveLength(1);
    expect(searchLibrary(db, "100%_")).toHaveLength(0); // LIKE wildcards are escaped
    await lookupBarcode(db, demoFoodProvider, DEMO_CODES.granola);
    expect(searchCache(db, "granola").map((x) => x.code)).toEqual([DEMO_CODES.granola]);
  });
  it("corrections are local: the provider record is kept, refreshes keep corrected fields, reset restores", async () => {
    await lookupBarcode(db, demoFoodProvider, DEMO_CODES.granola);
    const orig = cachedProduct(db, DEMO_CODES.granola)!;
    const id = (saveProduct(db, orig) as { id: string }).id;
    const f = getFood(db, id)!;
    expect(f.complete).toBe(true);
    expect(f.nutrients.fibre).toBeNull(); // missing stays missing
    expect(updateFood(db, id, { name: f.name, brand: f.brand, basis: f.basis, nutrients: { ...f.nutrients, kcal: 470, fibre: 6 }, servings: f.servings, note: null, verified: true }).ok).toBe(true);
    expect(getFood(db, id)!.corrected.sort()).toEqual(["fibre", "kcal"]);
    expect(cachedProduct(db, DEMO_CODES.granola)!.nutrients.kcal).toBe(455); // original untouched
    const newer = { ...orig, nutrients: { ...orig.nutrients, kcal: 460, protein: 10 } };
    expect(applyProviderUpdate(db, id, newer).sort()).toEqual(["protein"]);
    expect(getFood(db, id)!.nutrients).toMatchObject({ kcal: 470, protein: 10, fibre: 6 });
    expect(resetCorrections(db, id)).toBe(true);
    expect(getFood(db, id)!.nutrients.kcal).toBe(455);
    expect(getFood(db, id)!.corrected).toEqual([]);
    const r = await refetchProduct(db, demoFoodProvider, DEMO_CODES.granola);
    expect(r.status).toBe("found");
  });
});

describe("food diary", () => {
  const product = (code: string) => (saveProduct(db, DEMO_PRODUCTS.find((x) => x.code === code)!) as { id: string }).id;
  it("history keeps its snapshot when the food is edited, refreshed or deleted", () => {
    const id = product(DEMO_CODES.skyr);
    const e = logFood(db, { foodId: id, date: TODAY, meal: "breakfast", amount: { quantity: 1, unit: "serving", servingLabel: "1 pot (150 g)" } }) as { id: string };
    const before = nutrientsOf(entriesFor(db, TODAY)[0]!);
    expect(before.kcal).toBeCloseTo(94.5);
    const f = getFood(db, id)!;
    updateFood(db, id, { name: "Skyr renamed", brand: f.brand, basis: f.basis, nutrients: { ...f.nutrients, kcal: 999 }, servings: [{ label: "big", amount: 500 }], note: null });
    applyProviderUpdate(db, id, { ...DEMO_PRODUCTS[0]!, nutrients: { ...DEMO_PRODUCTS[0]!.nutrients, protein: 50 } });
    deleteFood(db, id);
    const after = entriesFor(db, TODAY)[0]!;
    expect(after.id).toBe(e.id);
    expect(after.name).toBe("Skyr natural");
    expect(nutrientsOf(after)).toEqual(before);
  });
  it("grams / ml / servings, unit checks, quick entries, move, copy, planned vs eaten", () => {
    const oats = product(DEMO_CODES.oats), cola = product(DEMO_CODES.cola);
    expect(logFood(db, { foodId: oats, date: TODAY, meal: "breakfast", amount: { quantity: 60, unit: "g" } }).ok).toBe(true);
    expect(logFood(db, { foodId: cola, date: TODAY, meal: "lunch", amount: { quantity: 100, unit: "g" } })).toMatchObject({ ok: false });
    expect(logFood(db, { foodId: cola, date: TODAY, meal: "lunch", amount: { quantity: 1, unit: "serving" } }).ok).toBe(true);
    expect(logQuick(db, { date: TODAY, meal: "snacks", name: null, values: { ...EMPTY_NUTRIENTS } })).toMatchObject({ ok: false });
    const q = logQuick(db, { date: TODAY, meal: "snacks", name: "Cake at work", values: { ...EMPTY_NUTRIENTS, kcal: 350, carbs: 40 } }) as { id: string };
    expect(updateEntry(db, q.id, { meal: "dinner" }).ok).toBe(true);
    const planned = logFood(db, { foodId: oats, date: "2026-03-21", meal: "breakfast", amount: { quantity: 80, unit: "g" }, status: "planned" });
    expect(planned.ok).toBe(true);
    const day = nutritionDay(db, TODAY, TODAY, TZ, 3600);
    expect(day.eaten.values.kcal).toBe(Math.round(372 * 0.6 + 0.99 + 350));
    expect(day.meals.find((m) => m.id === "dinner")!.entries[0]!.name).toBe("Cake at work");
    expect(day.eaten.missing.protein).toBe(1); // the quick entry has no protein: counted, not zero
    const tomorrow = nutritionDay(db, "2026-03-21", TODAY, TZ, 3600);
    expect(tomorrow.eaten.count).toBe(0);
    expect(tomorrow.planned.values.kcal).toBeCloseTo(297.6, 0);
    const ids = entriesFor(db, TODAY, "breakfast").map((x) => x.id);
    expect(copyEntries(db, ids, { date: "2026-03-22", status: "planned" }).ok).toBe(true);
    expect(entriesFor(db, "2026-03-22")[0]!.status).toBe("planned");
  });
  it("recipes: per 100 g cooked and per serving; saved meals log as separate foods; duplicate", () => {
    const oats = product(DEMO_CODES.oats), skyr = product(DEMO_CODES.skyr);
    const r = saveRecipe(db, { kind: "recipe", name: "Protein pancakes", note: null, cookedGrams: 300, servings: 2, items: [{ foodId: oats, amount: { quantity: 80, unit: "g" } }, { foodId: skyr, amount: { quantity: 200, unit: "g" } }] }) as { id: string; incomplete: string[] };
    const rec = getFood(db, r.id)!;
    const total = 372 * 0.8 + 63 * 2;
    expect(rec.basis).toBe("100g");
    expect(rec.nutrients.kcal).toBe(Math.round((total / 300) * 100));
    expect(rec.servings[0]).toEqual({ label: "1 serving", amount: 150 });
    expect(logFood(db, { foodId: r.id, date: TODAY, meal: "breakfast", amount: { quantity: 1, unit: "serving" } }).ok).toBe(true);
    const meal = saveRecipe(db, { kind: "meal", name: "Usual breakfast", note: null, cookedGrams: null, servings: 1, items: [{ foodId: oats, amount: { quantity: 50, unit: "g" } }, { foodId: skyr, amount: { quantity: 1, unit: "serving" } }] }) as { id: string };
    expect(logSavedMeal(db, { mealId: meal.id, date: TODAY, meal: "lunch" })).toMatchObject({ ok: true, ids: expect.any(Array) });
    expect(entriesFor(db, TODAY, "lunch")).toHaveLength(2);
    expect(duplicateRecipe(db, r.id).ok).toBe(true);
    expect(usedFoods(db, TODAY, { order: "frequent" }).length).toBeGreaterThan(0);
  });
});

describe("history, energy balance and calendar intake", () => {
  it("only complete, finished days with calories feed averages and energy balance", () => {
    const oats = (saveProduct(db, DEMO_PRODUCTS[1]!) as { id: string }).id;
    const b = emptyBatch();
    const src = { provider: "google" as const, platform: "ROLLUP" };
    for (let i = 1; i <= 6; i++) {
      const d = new Date(Date.parse(`${TODAY}T00:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10);
      logFood(db, { foodId: oats, date: d, meal: "breakfast", amount: { quantity: 500, unit: "g" } }); // 1860 kcal
      if (i <= 5) setDayComplete(db, d, true);
      b.daily.push({ source: src, metric: "total_kcal", date: d, value: 2400, unit: "kcal" });
    }
    writeBatch(db, b, null);
    const h = nutritionHistory(db, TODAY, 3600, "7d");
    expect(h.average.days).toBe(5);
    expect(h.balance.have).toBe(5);
    expect(h.balance.mean).toBe(1860 - 2400);
    expect(h.days.find((d) => d.date === TODAY)!.kcal).toBeNull(); // nothing logged today: null, not 0
    const intake = intakeByDay(db, "2026-03-01", TODAY);
    expect(intake.get("2026-03-14")).toMatchObject({ kcal: 1860, complete: false });
  });
});

describe("data protection", () => {
  it.skipIf(WINDOWS_ONLY)("backup, export and delete-all include the nutrition tables", async () => {
    const file = path.join(home, "data", "baseline.db");
    mkdirSync(path.dirname(file), { recursive: true });
    const d = openDatabase(file);
    const id = (createCustomFood(d, custom({ barcode: gtin("000000002002") })) as { id: string }).id;
    logFood(d, { foodId: id, date: TODAY, meal: "breakfast", amount: { quantity: 1, unit: "serving" } });
    setDayComplete(d, TODAY, true);
    addWater(d, TODAY, 500);
    setFavourite(d, id, true);
    mkdirSync(path.join(home, "backups"), { recursive: true });
    const bk = await createBackup(d, "manual", home);
    const v = verifyBackup(bk.file);
    expect(v.ok).toBe(true);
    const copy = openDatabase(bk.file);
    expect((copy.$client.prepare("select count(*) n from diary_entries").get() as { n: number }).n).toBe(1);
    copy.$client.close();
    const ex = await exportAll(d, 3600, home);
    for (const tname of ["foods", "food_barcodes", "recipe_items", "diary_entries", "diary_days", "water_entries"]) expect(ex.counts[tname]).toBeGreaterThanOrEqual(tname === "recipe_items" ? 0 : 1);
    expect(readFileSync(path.join(ex.dir, "diary_entries.csv"), "utf8")).toMatch(/Overnight oats/);
    deleteAllData(d, home);
    for (const tname of ["foods", "food_barcodes", "diary_entries", "diary_days", "water_entries", "food_cache", "food_images"]) {
      expect((d.$client.prepare(`select count(*) n from ${tname}`).get() as { n: number }).n).toBe(0);
    }
    d.$client.close();
  });
  it.skipIf(WINDOWS_ONLY)("migration 0005 only adds tables to a 0.7.1 database", async () => {
    const Database = (await import("better-sqlite3")).default;
    const { drizzle } = await import("drizzle-orm/better-sqlite3");
    const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
    const src = path.join(process.cwd(), "src/server/db/migrations"), old = path.join(home, "migrations-0.7.1");
    cpSync(src, old, { recursive: true });
    const journal = JSON.parse(readFileSync(path.join(old, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
    // a 0.7.1 database has every migration before 0005 and none after it
    const later = journal.entries.filter((e) => e.tag >= "0005");
    journal.entries = journal.entries.filter((e) => e.tag < "0005");
    writeFileSync(path.join(old, "meta/_journal.json"), JSON.stringify(journal));
    for (const e of later) rmSync(path.join(old, `${e.tag}.sql`));
    const file = path.join(home, "old.db");
    const raw = new Database(file);
    migrate(drizzle(raw), { migrationsFolder: old });
    raw.prepare("insert into weight_phases (id, kind, name, start_date, start_kg, created_at, updated_at) values ('p1', 'cut', 'Cut', '2026-03-01', 80, 1, 1)").run();
    const before = (raw.prepare("select count(*) n from sqlite_master where type = 'table'").get() as { n: number }).n;
    raw.close();
    const up = openDatabase(file);
    const after = (up.$client.prepare("select count(*) n from sqlite_master where type = 'table'").get() as { n: number }).n;
    expect(after - before).toBe(16); // 0005 nutrition (8) + 0006 routines and supplements (8)
    expect(up.$client.prepare("select name from weight_phases").get()).toEqual({ name: "Cut" });
    up.$client.close();
  });
  it.skipIf(WINDOWS_ONLY)("migration 0006 only adds tables to a 0.9.2 database and keeps its diary", async () => {
    const Database = (await import("better-sqlite3")).default;
    const { drizzle } = await import("drizzle-orm/better-sqlite3");
    const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
    const src = path.join(process.cwd(), "src/server/db/migrations"), old = path.join(home, "migrations-0.9.2");
    cpSync(src, old, { recursive: true });
    const journal = JSON.parse(readFileSync(path.join(old, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
    journal.entries = journal.entries.filter((e) => e.tag < "0006");
    writeFileSync(path.join(old, "meta/_journal.json"), JSON.stringify(journal));
    rmSync(path.join(old, "0006_routines_supplements.sql"));
    const file = path.join(home, "old-092.db");
    const raw = new Database(file);
    migrate(drizzle(raw), { migrationsFolder: old });
    raw.prepare("insert into diary_entries (id, date, meal, sort, food_id, kind, name, basis, per, quantity, unit, status, created_at, updated_at) values ('e1', '2026-03-01', 'lunch', 0, null, 'quick', 'Fictional lunch', 'serving', '{\"kcal\":500}', 1, 'serving', 'eaten', 1, 1)").run();
    const tablesBefore = new Set((raw.prepare("select name from sqlite_master where type = 'table'").all() as { name: string }[]).map((r) => r.name));
    raw.close();
    const up = openDatabase(file);
    const added = (up.$client.prepare("select name from sqlite_master where type = 'table'").all() as { name: string }[]).map((r) => r.name).filter((n) => !tablesBefore.has(n)).sort();
    expect(added).toEqual(["generic_favourites", "routine_applications", "routine_items", "routine_supplements", "routines", "supplement_logs", "supplement_plans", "supplements"]);
    expect(up.$client.prepare("select name, quantity from diary_entries").get()).toEqual({ name: "Fictional lunch", quantity: 1 });
    up.$client.close();
  });
});

vi.restoreAllMocks();
