import { beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type DB } from "@/server/db/client";
import { createCustomFood, type FoodInput } from "@/server/food/library";
import { copyEntries, deleteEntries, entriesFor, logFood, logQuick, logSavedMeal, saveRecipe, updateEntry } from "@/server/food/diary";
import { applyRoutine, createRoutine } from "@/server/food/routines";
import { earlierPlanned, intakeByDay, nutritionDay, nutritionHistory } from "@/server/analytics/nutrition";
import { EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";

/**
 * rc.8 simplified food logging, on FICTIONAL data: every entry you add counts for its day (manual, quick, recipe,
 * saved meal, copy, routine), and entries planned with an earlier version are kept, never counted silently, and
 * counted or deleted only on request. No schema change: databases and backups from earlier versions open unchanged.
 */
const TODAY = "2026-03-18", TZ = "Europe/Brussels", NOW = Date.parse("2026-03-18T10:00:00Z");
const YESTERDAY = "2026-03-17", TOMORROW = "2026-03-19";
let db: DB;
let oats: string, skyr: string;
const food = (name: string, kcal: number, protein: number): string => {
  const r = createCustomFood(db, { name, brand: null, basis: "100g", nutrients: { ...EMPTY_NUTRIENTS, kcal, protein, carbs: 10, fat: 2 }, servings: [{ label: "1 pot", amount: 150 }], note: null } satisfies FoodInput, { now: NOW - 86_400_000 });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const day = (date: string) => nutritionDay(db, date, TODAY, TZ, 3600);
beforeEach(() => {
  db = openDatabase(":memory:");
  oats = food("Fictional oats", 380, 13);
  skyr = food("Fictional skyr", 60, 11);
});

describe("rc.8: everything you add counts", () => {
  it("manual, quick, recipe and saved meal entries count without a status or time", () => {
    expect(logFood(db, { foodId: oats, date: TODAY, meal: "breakfast", amount: { quantity: 100, unit: "g" } }, NOW).ok).toBe(true);
    expect(logQuick(db, { date: TODAY, meal: "snack", name: "Fictional bar", values: { ...EMPTY_NUTRIENTS, kcal: 200 } }, NOW).ok).toBe(true);
    const recipe = saveRecipe(db, { kind: "recipe", name: "Fictional porridge", note: null, cookedGrams: null, servings: 1, items: [{ foodId: oats, amount: { quantity: 50, unit: "g" } }] }) as { id: string };
    expect(logFood(db, { foodId: recipe.id, date: TODAY, meal: "lunch", amount: { quantity: 1, unit: "serving" } }, NOW).ok).toBe(true);
    const meal = saveRecipe(db, { kind: "meal", name: "Fictional breakfast", note: null, cookedGrams: null, servings: 1, items: [{ foodId: skyr, amount: { quantity: 100, unit: "g" } }] }) as { id: string };
    expect(logSavedMeal(db, { mealId: meal.id, date: TODAY, meal: "dinner" }, NOW).ok).toBe(true);
    const e = entriesFor(db, TODAY);
    expect(e.every((x) => x.status === "eaten" && x.timeMs === null)).toBe(true);
    expect(day(TODAY).eaten.values.kcal).toBe(380 + 200 + 190 + 60);
    expect(day(TODAY).planned.count).toBe(0);
  });

  it("food on a future day counts for that day, never in history up to today", () => {
    logFood(db, { foodId: oats, date: TOMORROW, meal: "breakfast", amount: { quantity: 100, unit: "g" } }, NOW);
    expect(day(TOMORROW).eaten.values.kcal).toBe(380);
    expect(nutritionHistory(db, TODAY, 3600, "7d").days.map((d) => d.date)).not.toContain(TOMORROW);
    expect(intakeByDay(db, "2026-03-01", TODAY).has(TOMORROW)).toBe(false);
  });

  it("a routine applied to a future day counts there", () => {
    const rid = (createRoutine(db, { name: "Fictional training day", items: [{ foodId: skyr, amount: { quantity: 200, unit: "g" }, meal: "snack" }] }, NOW) as { id: string }).id;
    expect(applyRoutine(db, { routineId: rid, date: TOMORROW, today: TODAY }, NOW).ok).toBe(true);
    expect(day(TOMORROW).eaten.values.kcal).toBe(120);
  });

  it("edit quantity, meal and date keep counting; delete removes", () => {
    const id = (logFood(db, { foodId: oats, date: TODAY, meal: "breakfast", amount: { quantity: 100, unit: "g" } }, NOW) as { id: string }).id;
    expect(updateEntry(db, id, { amount: { quantity: 50, unit: "g" }, meal: "lunch", date: YESTERDAY }, NOW).ok).toBe(true);
    expect(day(TODAY).eaten.count).toBe(0);
    expect(day(YESTERDAY).eaten.values.kcal).toBe(190);
    expect(entriesFor(db, YESTERDAY)[0]!.meal).toBe("lunch");
    expect(deleteEntries(db, [id])).toBe(1);
    expect(day(YESTERDAY).eaten.count).toBe(0);
  });
});

describe("rc.8 migration: entries planned with an earlier version", () => {
  // What an earlier version left behind: planned entries (with a time) on past, current and future days.
  const legacy = () => {
    logFood(db, { foodId: oats, date: YESTERDAY, meal: "breakfast", amount: { quantity: 100, unit: "g" }, status: "planned", timeMs: NOW - 86_400_000 }, NOW - 86_400_000);
    logFood(db, { foodId: skyr, date: TODAY, meal: "snack", amount: { quantity: 100, unit: "g" }, status: "planned" }, NOW);
    logFood(db, { foodId: skyr, date: TOMORROW, meal: "snack", amount: { quantity: 200, unit: "g" }, status: "planned" }, NOW);
    logFood(db, { foodId: oats, date: TODAY, meal: "breakfast", amount: { quantity: 50, unit: "g" }, status: "eaten" }, NOW);
  };

  it("are kept, never deleted, and never counted as eaten", () => {
    legacy();
    expect(entriesFor(db, YESTERDAY)).toHaveLength(1);
    expect(entriesFor(db, YESTERDAY)[0]!.timeMs).not.toBeNull(); // stored time kept as it was
    expect(day(YESTERDAY).eaten.count).toBe(0);
    expect(day(TODAY).eaten.values.kcal).toBe(190); // only the eaten oats
    expect(day(TODAY).planned.values.kcal).toBe(60);
    expect(day(TOMORROW).eaten.count).toBe(0);
    expect(intakeByDay(db, "2026-03-01", TODAY).has(YESTERDAY)).toBe(false);
    expect(nutritionHistory(db, TODAY, 3600, "7d").days.find((d) => d.date === YESTERDAY)!.count).toBe(0);
  });

  it("are listed for review, newest first", () => {
    legacy();
    expect(earlierPlanned(db)).toEqual({ count: 3, days: [{ date: TOMORROW, n: 1 }, { date: TODAY, n: 1 }, { date: YESTERDAY, n: 1 }] });
  });

  it("count only when you count one; delete only when you delete one", () => {
    legacy();
    const [p] = entriesFor(db, YESTERDAY);
    expect(updateEntry(db, p!.id, { status: "eaten" }, NOW).ok).toBe(true);
    expect(day(YESTERDAY).eaten.values.kcal).toBe(380);
    const [q] = entriesFor(db, TOMORROW);
    expect(deleteEntries(db, [q!.id])).toBe(1);
    expect(earlierPlanned(db)).toEqual({ count: 1, days: [{ date: TODAY, n: 1 }] });
  });

  it("editing amount, meal or date of one keeps it uncounted until you count it", () => {
    legacy();
    const [p] = entriesFor(db, TODAY).filter((e) => e.status === "planned");
    expect(updateEntry(db, p!.id, { amount: { quantity: 150, unit: "g" }, meal: "lunch" }, NOW).ok).toBe(true);
    expect(entriesFor(db, TODAY).find((e) => e.id === p!.id)!.status).toBe("planned");
    expect(day(TODAY).eaten.values.kcal).toBe(190);
  });

  it("a copy of one is a new entry and counts where it lands", () => {
    legacy();
    const [p] = entriesFor(db, YESTERDAY);
    expect(copyEntries(db, [p!.id], { date: TODAY, status: "eaten" }, NOW).ok).toBe(true);
    expect(day(TODAY).eaten.values.kcal).toBe(190 + 380);
    expect(entriesFor(db, YESTERDAY)[0]!.status).toBe("planned"); // the original stays as it was
  });

});
