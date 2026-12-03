import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase, type DB } from "@/server/db/client";
import { copyGenericFood, createCustomFood, deleteFood, favouriteFoods, getFood, setFavourite, updateFood, type FoodInput } from "@/server/food/library";
import { entriesFor, logFood, recipeItemsOf, saveRecipe, updateEntry } from "@/server/food/diary";
import { activeApplications, applyRoutine, createRoutine, deleteRoutine, duplicateRoutine, getRoutine, listRoutines, routineFromDay, undoApplication, updateRoutine } from "@/server/food/routines";
import { adherenceView, checklist, clearRecord, createSupplement, recordSupplement, takeAllPlanned, archiveSupplement, type SupplementInput } from "@/server/supplements";
import { searchFoods, usageStats } from "@/server/food/search";
import { nutritionDay } from "@/server/analytics/nutrition";
import { ensureDefaultHabits, entriesBetween, listHabits } from "@/server/journal";
import { exportAll } from "@/server/data/export";
import { deleteAllData } from "@/server/data/delete";
import { EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";
import { weekdayOf } from "@/lib/nutrition/routines";

// FICTIONAL data only. Dates are fixed; 2026-03-16 is a Monday.
const TODAY = "2026-03-18", TZ = "Europe/Brussels", NOW = Date.parse("2026-03-18T10:00:00Z");
const MON = "2026-03-16", TUE = "2026-03-17", THU = "2026-03-19", FRI = "2026-03-20";
const RICE = "ref:ciqual:9104", CHICKEN = "ref:ciqual:36018";
let db: DB, home: string;
beforeEach(() => { db = openDatabase(":memory:"); home = mkdtempSync(path.join(os.tmpdir(), "baseline-routines-")); });
afterEach(() => rmSync(home, { recursive: true, force: true }));

const oats = (): string => {
  const r = createCustomFood(db, { name: "Fictional overnight oats", brand: null, basis: "100g", nutrients: { ...EMPTY_NUTRIENTS, kcal: 150, protein: 6, carbs: 22, fat: 4 }, servings: [{ label: "1 jar", amount: 250 }], note: null } satisfies FoodInput, { now: NOW - 86_400_000 * 10 });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const supp = (o: Partial<SupplementInput> = {}): string => {
  const r = createSupplement(db, { name: "Creatine (fictional)", brand: null, dose: 5, unit: "g", timeOfDay: "morning", note: null, weekdays: [0, 1, 2, 3, 4, 5, 6], nutrients: null, countNutrients: false, ...o }, NOW - 86_400_000 * 30);
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const kcalOf = (date: string, status?: "eaten" | "planned") => {
  const d = nutritionDay(db, date, TODAY, TZ, 3600);
  return (status === "planned" ? d.planned : d.eaten).values.kcal;
};

describe("generic foods (reference-foods@1)", () => {
  it("log like any food with a snapshot, favourite, and stay read-only", () => {
    const r = logFood(db, { foodId: RICE, date: TODAY, meal: "lunch", amount: { quantity: 200, unit: "g" } }, NOW);
    expect(r.ok).toBe(true);
    const [e] = entriesFor(db, TODAY);
    expect(e).toMatchObject({ foodId: RICE, name: "Witte rijst, gekookt", quantity: 200, basis: "100g" });
    expect(e!.per.kcal).toBe(155);
    expect(setFavourite(db, RICE, true)).toBe(true);
    expect(getFood(db, RICE)?.favourite).toBe(true);
    expect(favouriteFoods(db).map((f) => f.id)).toContain(RICE);
    expect(updateFood(db, RICE, { name: "x", brand: null, basis: "100g", nutrients: EMPTY_NUTRIENTS, servings: [], note: null })).toMatchObject({ ok: false });
    expect(deleteFood(db, RICE)).toBe(false);
    expect(getFood(db, RICE)?.nutrients.kcal).toBe(155);
  });
  it("personal copies are editable without touching the reference", () => {
    const c = copyGenericFood(db, CHICKEN, NOW);
    expect(c.ok).toBe(true);
    const copy = getFood(db, (c as { id: string }).id)!;
    expect(copy).toMatchObject({ kind: "custom", name: "Kipfilet, zonder vel, gebakken/gegrild (mine)" });
    expect(copy.note).toMatch(/CIQUAL|Ciqual/);
    expect(updateFood(db, copy.id, { name: copy.name, brand: null, basis: "100g", nutrients: { ...copy.nutrients, kcal: 150 }, servings: [{ label: "1 fillet", amount: 140 }], note: copy.note }).ok).toBe(true);
    expect(getFood(db, CHICKEN)?.nutrients.kcal).toBe(141);
  });
});

describe("unified search (food-search@1) with local usage", () => {
  it("ranks your logged food first, remembers last and usual amounts, finds barcodes", () => {
    const id = oats();
    for (const [d, q] of [[MON, 250], [TUE, 250], [TODAY, 300]] as const) logFood(db, { foodId: id, date: d, meal: "breakfast", amount: { quantity: q, unit: "g" } }, Date.parse(`${d}T07:00:00Z`));
    const u = usageStats(db, TODAY).get(id)!;
    expect(u).toMatchObject({ count: 3, lastDate: TODAY, last: { quantity: 300 }, usual: { quantity: 250, times: 2 } });
    const r = searchFoods(db, "oats", TODAY);
    expect(r[0]).toMatchObject({ id, kind: "personal" });
    expect(r.some((x) => x.kind === "generic" && /Havermout/.test(x.name))).toBe(true);
    expect(searchFoods(db, "havermout", TODAY)[0]!.food?.kind).toBe("generic");
    expect(searchFoods(db, "", TODAY)).toEqual([]);
  });
});

describe("daily routines (routines@1)", () => {
  it("saves a day, applies it as planned food to an empty day, and never marks the day complete", () => {
    const id = oats();
    logFood(db, { foodId: id, date: MON, meal: "breakfast", amount: { quantity: 250, unit: "g" } }, NOW);
    logFood(db, { foodId: RICE, date: MON, meal: "lunch", amount: { quantity: 200, unit: "g" } }, NOW);
    logFood(db, { foodId: CHICKEN, date: MON, meal: "lunch", amount: { quantity: 150, unit: "g" } }, NOW);
    const r = routineFromDay(db, MON, "Training day", {}, NOW);
    expect(r.ok).toBe(true);
    const rid = (r as { id: string }).id;
    const rt = getRoutine(db, rid)!;
    expect(rt.items.map((i) => [i.meal, i.name])).toEqual([["breakfast", "Fictional overnight oats"], ["lunch", "Witte rijst, gekookt"], ["lunch", "Kipfilet, zonder vel, gebakken/gegrild"]]);
    expect(rt.totals.values.kcal).toBeCloseTo(375 + 310 + 211.5, 5);
    const a = applyRoutine(db, { routineId: rid, date: THU, today: TODAY, status: "planned" }, NOW);
    expect(a.ok).toBe(true);
    const e = entriesFor(db, THU);
    expect(e.map((x) => [x.meal, x.name, x.quantity, x.status])).toEqual([["breakfast", "Fictional overnight oats", 250, "planned"], ["lunch", "Witte rijst, gekookt", 200, "planned"], ["lunch", "Kipfilet, zonder vel, gebakken/gegrild", 150, "planned"]]);
    expect(kcalOf(THU)).toBeNull(); // planned food is not intake
    expect(nutritionDay(db, THU, TODAY, TZ, 3600).complete).toBe(false);
  });
  it("rc.8: applied food counts for its day, today or a future day (no eaten/planned choice)", () => {
    const rid = (createRoutine(db, { name: "Rest day", items: [{ foodId: RICE, amount: { quantity: 100, unit: "g" }, meal: "dinner" }] }, NOW) as { id: string }).id;
    expect(applyRoutine(db, { routineId: rid, date: THU, today: TODAY }, NOW).ok).toBe(true); // default: counts
    expect(kcalOf(THU)).toBe(155);
    expect(applyRoutine(db, { routineId: rid, date: TODAY, today: TODAY }, NOW).ok).toBe(true);
    expect(kcalOf(TODAY)).toBe(155);
  });
  it("never changes a day with food silently: conflict → append or replace planned; eaten entries are kept", () => {
    const rid = (createRoutine(db, { name: "Standard weekday", items: [{ foodId: RICE, amount: { quantity: 100, unit: "g" }, meal: "lunch" }] }, NOW) as { id: string }).id;
    logFood(db, { foodId: CHICKEN, date: TODAY, meal: "lunch", amount: { quantity: 100, unit: "g" }, status: "eaten" }, NOW);
    logFood(db, { foodId: CHICKEN, date: TODAY, meal: "dinner", amount: { quantity: 120, unit: "g" }, status: "planned" }, NOW);
    expect(applyRoutine(db, { routineId: rid, date: TODAY, today: TODAY, status: "planned" }, NOW)).toMatchObject({ ok: false, reason: "conflict", planned: 1, eaten: 1 });
    expect(entriesFor(db, TODAY)).toHaveLength(2);
    const a = applyRoutine(db, { routineId: rid, date: TODAY, today: TODAY, status: "planned", mode: "replace" }, NOW);
    expect(a).toMatchObject({ ok: true, replaced: 1 });
    const after = entriesFor(db, TODAY);
    expect(after.map((x) => [x.name, x.status]).sort()).toEqual([["Kipfilet, zonder vel, gebakken/gegrild", "eaten"], ["Witte rijst, gekookt", "planned"]]);
    // undo restores the planned entry it replaced and removes what it added
    expect(undoApplication(db, (a as { applicationId: string }).applicationId, NOW)).toMatchObject({ ok: true, removed: 1, restored: 1 });
    expect(entriesFor(db, TODAY).map((x) => [x.meal, x.status]).sort()).toEqual([["dinner", "planned"], ["lunch", "eaten"]]);
  });
  it("prevents applying the same routine twice by accident", () => {
    const rid = (createRoutine(db, { name: "Weekend", items: [{ foodId: RICE, amount: { quantity: 100, unit: "g" }, meal: "lunch" }] }, NOW) as { id: string }).id;
    expect(applyRoutine(db, { routineId: rid, date: FRI, today: TODAY, status: "planned" }, NOW).ok).toBe(true);
    expect(applyRoutine(db, { routineId: rid, date: FRI, today: TODAY, status: "planned", mode: "append" }, NOW)).toMatchObject({ ok: false, reason: "duplicate" });
    expect(applyRoutine(db, { routineId: rid, date: FRI, today: TODAY, status: "planned", mode: "append", force: true }, NOW).ok).toBe(true);
    expect(entriesFor(db, FRI)).toHaveLength(2);
    // once its entries are gone, applying again is not a duplicate
    for (const e of entriesFor(db, FRI)) updateEntry(db, e.id, { date: THU }, NOW);
    expect(activeApplications(db, FRI)).toHaveLength(0);
    expect(applyRoutine(db, { routineId: rid, date: FRI, today: TODAY, status: "planned" }, NOW).ok).toBe(true);
  });
  it("editing a routine or an applied entry never changes the other or earlier days", () => {
    const rid = (createRoutine(db, { name: "Cutting", items: [{ foodId: RICE, amount: { quantity: 100, unit: "g" }, meal: "lunch" }] }, NOW) as { id: string }).id;
    applyRoutine(db, { routineId: rid, date: TODAY, today: TODAY, status: "eaten" }, NOW);
    expect(updateRoutine(db, rid, { items: [{ keep: 0, quantity: 250 }] }, NOW).ok).toBe(true);
    expect(entriesFor(db, TODAY)[0]!.quantity).toBe(100);
    updateEntry(db, entriesFor(db, TODAY)[0]!.id, { amount: { quantity: 80, unit: "g" } }, NOW);
    expect(getRoutine(db, rid)!.items[0]!.quantity).toBe(250);
    expect(kcalOf(TODAY)).toBeCloseTo(124, 5);
  });
  it("weekday assignment is exclusive; rename, duplicate, favourite, delete", () => {
    const a = (createRoutine(db, { name: "Training day", items: [{ foodId: RICE, amount: { quantity: 100, unit: "g" }, meal: "lunch" }], weekdays: [1, 3, 5] }, NOW) as { id: string }).id;
    const b = (createRoutine(db, { name: "Rest day", items: [{ foodId: CHICKEN, amount: { quantity: 100, unit: "g" }, meal: "lunch" }], weekdays: [2, 4] }, NOW) as { id: string }).id;
    updateRoutine(db, b, { weekdays: [2, 4, 5, 6, 0] }, NOW);
    expect(getRoutine(db, a)!.weekdays).toEqual([1, 3]);
    expect(getRoutine(db, b)!.weekdays).toEqual([0, 2, 4, 5, 6]);
    expect(weekdayOf(MON)).toBe(1);
    updateRoutine(db, a, { name: "Gym day", favourite: true }, NOW);
    const d = duplicateRoutine(db, a, NOW);
    expect(getRoutine(db, (d as { id: string }).id)).toMatchObject({ name: "Gym day (copy)", weekdays: [] });
    expect(listRoutines(db)[0]!.name).toBe("Gym day");
    expect(deleteRoutine(db, b)).toBe(true);
    expect(listRoutines(db)).toHaveLength(2);
  });
  it("plans its supplements without marking them taken", () => {
    const s = supp({ weekdays: [] }); // not on a weekday schedule: only via the routine
    const rid = (createRoutine(db, { name: "Training day", items: [], supplementIds: [s] }, NOW) as { id: string }).id;
    expect(checklist(db, THU, TZ)).toHaveLength(0);
    expect(applyRoutine(db, { routineId: rid, date: THU, today: TODAY, status: "planned" }, NOW)).toMatchObject({ ok: true, supplements: 1 });
    expect(checklist(db, THU, TZ).map((i) => [i.supplement.name, i.state])).toEqual([["Creatine (fictional)", "planned"]]);
  });
});

describe("supplements (supplements@1)", () => {
  it("schedule, take with a different dose, skip, undo, take all with confirmation", () => {
    const c = supp();
    const fish = supp({ name: "Fish oil (fictional)", dose: 2, unit: "capsule", timeOfDay: "evening", weekdays: [1, 3, 5] });
    expect(checklist(db, TUE, TZ).map((i) => i.supplement.name)).toEqual(["Creatine (fictional)"]);
    expect(checklist(db, MON, TZ).map((i) => [i.supplement.name, i.state])).toEqual([["Creatine (fictional)", "planned"], ["Fish oil (fictional)", "planned"]]);
    recordSupplement(db, { supplementId: c, date: MON, status: "taken", dose: 3 }, TZ, NOW);
    recordSupplement(db, { supplementId: fish, date: MON, status: "skipped" }, TZ, NOW);
    const mon = checklist(db, MON, TZ);
    expect(mon.map((i) => [i.state, i.log?.dose ?? null])).toEqual([["taken", 3], ["skipped", null]]);
    expect(clearRecord(db, fish, MON, TZ)).toBe(true);
    expect(checklist(db, MON, TZ)[1]!.state).toBe("planned");
    expect(takeAllPlanned(db, MON, TZ, NOW)).toEqual([fish]);
    expect(checklist(db, MON, TZ).every((i) => i.state === "taken")).toBe(true);
  });
  it("adherence counts taken ÷ scheduled for past days only", () => {
    const c = supp();
    recordSupplement(db, { supplementId: c, date: MON, status: "taken" }, TZ, NOW);
    recordSupplement(db, { supplementId: c, date: TUE, status: "skipped" }, TZ, NOW);
    const [v] = adherenceView(db, [MON, TUE, TODAY, THU], TODAY, TZ);
    expect(v!.adherence).toEqual({ scheduled: 2, taken: 1, skipped: 1, rate: 0.5 });
    expect(v!.days.map((d) => d.state)).toEqual(["taken", "skipped", "planned", "planned"]);
    archiveSupplement(db, c, true, NOW);
    expect(checklist(db, THU, TZ)).toHaveLength(0);
  });
  it("fills the journal's Supplements habit from the checklist (no double entry)", () => {
    ensureDefaultHabits(db);
    const habit = listHabits(db).find((h) => h.name === "Supplements")!;
    const c = supp(), d = supp({ name: "Magnesium (fictional)", dose: 300, unit: "mg" });
    recordSupplement(db, { supplementId: c, date: MON, status: "taken" }, TZ, NOW);
    expect(entriesBetween(db, MON, MON).get(habit.id)?.get(MON)).toBeUndefined(); // one still planned
    recordSupplement(db, { supplementId: d, date: MON, status: "taken" }, TZ, NOW);
    expect(entriesBetween(db, MON, MON).get(habit.id)?.get(MON)).toBe(1);
    recordSupplement(db, { supplementId: d, date: MON, status: "skipped" }, TZ, NOW);
    expect(entriesBetween(db, MON, MON).get(habit.id)?.get(MON)).toBe(0);
  });
  it("counts nutrients only when you opt in, scaled by the actual dose; unknown stays unknown", () => {
    const whey = supp({ name: "Whey (fictional)", dose: 1, unit: "scoop", nutrients: { ...EMPTY_NUTRIENTS, kcal: 120, protein: 24 }, countNutrients: true });
    const vit = supp({ name: "Vitamin D (fictional)", dose: 1000, unit: "IU", nutrients: { ...EMPTY_NUTRIENTS, kcal: 0 }, countNutrients: false });
    recordSupplement(db, { supplementId: whey, date: TODAY, status: "taken", dose: 2 }, TZ, NOW);
    recordSupplement(db, { supplementId: vit, date: TODAY, status: "taken" }, TZ, NOW);
    const d = nutritionDay(db, TODAY, TODAY, TZ, 3600);
    expect(d.eaten.values.kcal).toBe(240);
    expect(d.eaten.values.protein).toBe(48);
    expect(d.eaten.values.carbs).toBeNull(); // not given → unknown, not 0
    expect(d.supplements).toEqual([{ name: "Whey (fictional)", kcal: 240 }]);
    recordSupplement(db, { supplementId: whey, date: TODAY, status: "skipped" }, TZ, NOW);
    expect(nutritionDay(db, TODAY, TODAY, TZ, 3600).eaten.values.kcal).toBeNull();
  });
});

describe("backup, export and delete-all include routines and supplements", () => {
  it("exports the new tables and delete-all empties them", async () => {
    const s = supp();
    recordSupplement(db, { supplementId: s, date: MON, status: "taken" }, TZ, NOW);
    const rid = (createRoutine(db, { name: "Training day", items: [{ foodId: RICE, amount: { quantity: 100, unit: "g" }, meal: "lunch" }], supplementIds: [s] }, NOW) as { id: string }).id;
    applyRoutine(db, { routineId: rid, date: THU, today: TODAY, status: "planned" }, NOW);
    setFavourite(db, RICE, true);
    const ex = await exportAll(db, 3600, home);
    for (const tname of ["generic_favourites", "routines", "routine_items", "routine_supplements", "routine_applications", "supplements", "supplement_logs", "supplement_plans"]) expect(ex.counts[tname]).toBeGreaterThanOrEqual(1);
    deleteAllData(db, home);
    for (const tname of ["generic_favourites", "routines", "routine_items", "routine_applications", "supplements", "supplement_logs", "supplement_plans"]) {
      expect((db.$client.prepare(`select count(*) n from ${tname}`).get() as { n: number }).n).toBe(0);
    }
  });
});

describe("generic foods as recipe ingredients", () => {
  it("a recipe can use a generic food and a personal food; search returns the food for the ingredient picker", () => {
    const r = saveRecipe(db, { kind: "recipe", name: "Fictional rice bowl", note: null, cookedGrams: null, servings: 2, items: [
      { foodId: RICE, amount: { quantity: 200, unit: "g" } },
      { foodId: oats(), amount: { quantity: 1, unit: "serving" } },
    ] }, undefined, NOW);
    expect(r.ok).toBe(true);
    const items = recipeItemsOf(db, (r as { id: string }).id);
    expect(items.map((i) => i.foodId)).toContain(RICE);
    expect(items.find((i) => i.foodId === RICE)!.per.kcal).toBe(getFood(db, RICE)!.nutrients.kcal);
    const hit = searchFoods(db, "rijst gekookt", TODAY).find((x) => x.id === RICE)!;
    expect(hit.kind).toBe("generic");
    expect(hit.food?.id).toBe(RICE);
  });
});
