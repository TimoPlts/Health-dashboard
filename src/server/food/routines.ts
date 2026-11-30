import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { DB } from "../db/client";
import * as t from "../db/schema";
import { EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";
import { baseAmount } from "@/lib/nutrition/diary";
import { checkApply, reassignWeekdays, routineTotals, type ApplyMode, type ApplyStatus, type RoutineItem } from "@/lib/nutrition/routines";
import { getFood } from "./library";
import { entriesFor, nextSort, resolveServing, type Amount } from "./diary";

/**
 * Daily routines storage (routines@1; rules in src/lib/nutrition/routines.ts). Extends the existing copy-day and
 * saved-meal features: a routine is a saved day with names, weekdays and supplements, applied as planned food.
 */
type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type ItemInput =
  | { keep: number; quantity?: number; meal?: string }
  | { foodId: string; amount: Amount; meal: string };

export interface RoutineView {
  id: string; name: string; note: string | null; favourite: boolean; weekdays: number[];
  items: (RoutineItem & { idx: number })[]; supplementIds: string[]; totals: ReturnType<typeof routineTotals>; updatedAt: number;
}

function itemsOf(db: DB, id: string) {
  return db.select().from(t.routineItems).where(eq(t.routineItems.routineId, id)).orderBy(asc(t.routineItems.idx)).all()
    .map((r) => ({ ...r, per: { ...EMPTY_NUTRIENTS, ...r.per } }));
}
const supplementIdsOf = (db: DB, id: string) =>
  db.select({ s: t.routineSupplements.supplementId }).from(t.routineSupplements).where(eq(t.routineSupplements.routineId, id)).orderBy(asc(t.routineSupplements.idx)).all().map((r) => r.s);

function view(db: DB, r: typeof t.routines.$inferSelect): RoutineView {
  const items = itemsOf(db, r.id);
  return { id: r.id, name: r.name, note: r.note, favourite: r.favourite, weekdays: r.weekdays ?? [], items, supplementIds: supplementIdsOf(db, r.id), totals: routineTotals(items), updatedAt: r.updatedAt };
}

/** Favourites first, then by name. */
export function listRoutines(db: DB): RoutineView[] {
  return db.select().from(t.routines).orderBy(desc(t.routines.favourite), asc(t.routines.name)).all().map((r) => view(db, r));
}
export function getRoutine(db: DB, id: string): RoutineView | null {
  const r = db.select().from(t.routines).where(eq(t.routines.id, id)).get();
  return r ? view(db, r) : null;
}

/** Resolve item inputs to snapshot rows: kept items keep their snapshot (optionally a new amount), new ones snapshot the food now. */
function resolveItems(db: DB, current: ReturnType<typeof itemsOf>, inputs: ItemInput[]): { rows: RoutineItem[] } | { error: string } {
  const rows: RoutineItem[] = [];
  for (const it of inputs) {
    if ("keep" in it) {
      const cur = current.find((c) => c.idx === it.keep);
      if (!cur) return { error: "An item was not found; reload and try again." };
      const quantity = it.quantity ?? cur.quantity;
      if (baseAmount({ basis: cur.basis, quantity, unit: cur.unit, servingAmount: cur.servingAmount }) === null || !(quantity > 0)) return { error: `Check the amount of ${cur.name}.` };
      rows.push({ meal: it.meal ?? cur.meal, foodId: cur.foodId, kind: cur.kind, name: cur.name, brand: cur.brand, basis: cur.basis, per: cur.per, quantity, unit: cur.unit, servingLabel: cur.servingLabel, servingAmount: cur.servingAmount });
      continue;
    }
    const f = getFood(db, it.foodId);
    if (!f) return { error: "A food was not found." };
    if (f.kind === "meal") return { error: "Add the foods of a saved meal one by one, or apply the meal to a day and save that day." };
    const sv = resolveServing(f, it.amount);
    if (!sv) return { error: `${f.name} has no serving size; use grams or millilitres.` };
    if (baseAmount({ basis: f.basis, quantity: it.amount.quantity, unit: it.amount.unit, servingAmount: sv.servingAmount }) === null) return { error: `Check the unit for ${f.name}.` };
    rows.push({ meal: it.meal, foodId: f.id, kind: f.kind === "recipe" ? "recipe" : "food", name: f.name, brand: f.brand, basis: f.basis, per: f.nutrients, quantity: it.amount.quantity, unit: it.amount.unit, servingLabel: sv.servingLabel, servingAmount: sv.servingAmount });
  }
  return { rows };
}

function writeItems(tx: DB, id: string, rows: RoutineItem[], supplementIds: string[] | undefined) {
  tx.delete(t.routineItems).where(eq(t.routineItems.routineId, id)).run();
  rows.forEach((r, idx) => tx.insert(t.routineItems).values({ ...r, routineId: id, idx }).run());
  if (supplementIds) {
    tx.delete(t.routineSupplements).where(eq(t.routineSupplements.routineId, id)).run();
    [...new Set(supplementIds)].forEach((s, idx) => tx.insert(t.routineSupplements).values({ routineId: id, supplementId: s, idx }).run());
  }
}

function setWeekdaysTx(tx: DB, id: string, weekdays: number[], now: number) {
  const all = tx.select({ id: t.routines.id, weekdays: t.routines.weekdays }).from(t.routines).all().map((r) => ({ id: r.id, weekdays: r.weekdays ?? [] }));
  for (const [rid, w] of reassignWeekdays(all, id, weekdays)) {
    const cur = all.find((a) => a.id === rid)!;
    if (JSON.stringify(cur.weekdays) !== JSON.stringify(w)) tx.update(t.routines).set({ weekdays: w, updatedAt: rid === id ? now : undefined }).where(eq(t.routines.id, rid)).run();
  }
}

export function createRoutine(db: DB, input: { name: string; note?: string | null; items: ItemInput[]; supplementIds?: string[]; weekdays?: number[] }, now = Date.now()): R<{ id: string }> {
  const res = resolveItems(db, [], input.items);
  if ("error" in res) return { ok: false, error: res.error };
  const id = crypto.randomUUID();
  db.transaction((tx) => {
    tx.insert(t.routines).values({ id, name: input.name.trim(), note: input.note ?? null, weekdays: [], createdAt: now, updatedAt: now }).run();
    writeItems(tx as unknown as DB, id, res.rows, input.supplementIds ?? []);
    if (input.weekdays?.length) setWeekdaysTx(tx as unknown as DB, id, input.weekdays, now);
  });
  return { ok: true, id };
}

/**
 * Save a diary day as a routine: every entry (eaten and planned) with its snapshot, meal and order, plus the
 * supplements recorded as taken or planned that day.
 */
export function routineFromDay(db: DB, date: string, name: string, opts: { includeSupplements?: boolean } = {}, now = Date.now()): R<{ id: string }> {
  const entries = entriesFor(db, date);
  const sups = opts.includeSupplements === false ? [] : [
    ...db.select({ s: t.supplementLogs.supplementId }).from(t.supplementLogs).where(and(eq(t.supplementLogs.date, date), eq(t.supplementLogs.status, "taken"))).all().map((r) => r.s),
    ...db.select({ s: t.supplementPlans.supplementId }).from(t.supplementPlans).where(eq(t.supplementPlans.date, date)).all().map((r) => r.s),
  ];
  if (!entries.length && !sups.length) return { ok: false, error: "That day has no food or supplements to save." };
  const id = crypto.randomUUID();
  db.transaction((tx) => {
    tx.insert(t.routines).values({ id, name: name.trim(), weekdays: [], createdAt: now, updatedAt: now }).run();
    const rows: RoutineItem[] = entries.map((e) => ({ meal: e.meal, foodId: e.foodId, kind: e.kind, name: e.name, brand: e.brand, basis: e.basis, per: { ...EMPTY_NUTRIENTS, ...e.per }, quantity: e.quantity, unit: e.unit, servingLabel: e.servingLabel, servingAmount: e.servingAmount }));
    writeItems(tx as unknown as DB, id, rows, sups);
  });
  return { ok: true, id };
}

export function updateRoutine(db: DB, id: string, patch: { name?: string; note?: string | null; favourite?: boolean; weekdays?: number[]; items?: ItemInput[]; supplementIds?: string[] }, now = Date.now()): R {
  const cur = db.select().from(t.routines).where(eq(t.routines.id, id)).get();
  if (!cur) return { ok: false, error: "Routine not found." };
  let rows: RoutineItem[] | null = null;
  if (patch.items) {
    const res = resolveItems(db, itemsOf(db, id), patch.items);
    if ("error" in res) return { ok: false, error: res.error };
    rows = res.rows;
  }
  db.transaction((tx) => {
    const set: Partial<typeof t.routines.$inferInsert> = { updatedAt: now };
    if (patch.name !== undefined) set.name = patch.name.trim();
    if (patch.note !== undefined) set.note = patch.note;
    if (patch.favourite !== undefined) set.favourite = patch.favourite;
    tx.update(t.routines).set(set).where(eq(t.routines.id, id)).run();
    if (rows) writeItems(tx as unknown as DB, id, rows, patch.supplementIds);
    else if (patch.supplementIds) writeItems(tx as unknown as DB, id, itemsOf(tx as unknown as DB, id), patch.supplementIds);
    if (patch.weekdays) setWeekdaysTx(tx as unknown as DB, id, patch.weekdays, now);
  });
  return { ok: true };
}

export function duplicateRoutine(db: DB, id: string, now = Date.now()): R<{ id: string }> {
  const cur = getRoutine(db, id);
  if (!cur) return { ok: false, error: "Routine not found." };
  const nid = crypto.randomUUID();
  db.transaction((tx) => {
    tx.insert(t.routines).values({ id: nid, name: `${cur.name} (copy)`.slice(0, 60), note: cur.note, weekdays: [], createdAt: now, updatedAt: now }).run();
    writeItems(tx as unknown as DB, nid, cur.items.map(({ idx: _i, ...r }) => r), cur.supplementIds);
  });
  return { ok: true, id: nid };
}

/** Delete a routine. Days it was applied to keep their entries (they are snapshots). */
export function deleteRoutine(db: DB, id: string) {
  let n = 0;
  db.transaction((tx) => {
    n = tx.delete(t.routines).where(eq(t.routines.id, id)).run().changes;
    tx.delete(t.routineItems).where(eq(t.routineItems.routineId, id)).run();
    tx.delete(t.routineSupplements).where(eq(t.routineSupplements.routineId, id)).run();
  });
  return n > 0;
}

/** Applications on a date that are still in effect (not undone, and at least one of their entries is still on that date or one of their supplement plans remains). */
export function activeApplications(db: DB, date: string) {
  const apps = db.select().from(t.routineApplications).where(and(eq(t.routineApplications.date, date), isNull(t.routineApplications.undoneAt))).orderBy(desc(t.routineApplications.appliedAt)).all();
  return apps.filter((a) => {
    const e = a.entryIds.length ? db.select({ id: t.diaryEntries.id }).from(t.diaryEntries).where(and(inArray(t.diaryEntries.id, a.entryIds), eq(t.diaryEntries.date, a.date))).limit(1).get() : undefined;
    const p = db.select({ d: t.supplementPlans.date }).from(t.supplementPlans).where(eq(t.supplementPlans.applicationId, a.id)).limit(1).get();
    return Boolean(e || p);
  });
}

export type ApplyResult =
  | { ok: true; applicationId: string; ids: string[]; supplements: number; replaced: number }
  | { ok: false; error: string; reason?: "conflict" | "duplicate" | "future_eaten" | "empty"; planned?: number; eaten?: number };

/** Apply a routine to a date (rules: src/lib/nutrition/routines.ts → checkApply). */
export function applyRoutine(db: DB, input: { routineId: string; date: string; today: string; status: ApplyStatus; mode?: ApplyMode; force?: boolean }, now = Date.now()): ApplyResult {
  const r = getRoutine(db, input.routineId);
  if (!r) return { ok: false, error: "Routine not found." };
  const existing = entriesFor(db, input.date);
  const check = checkApply({
    items: r.items.length, supplements: r.supplementIds.length, date: input.date, today: input.today, status: input.status, mode: input.mode, force: input.force,
    existing: { planned: existing.filter((e) => e.status === "planned").length, eaten: existing.filter((e) => e.status === "eaten").length },
    alreadyApplied: activeApplications(db, input.date).some((a) => a.routineId === r.id),
  });
  if (!check.ok) {
    const msg = { conflict: "This day already has food.", duplicate: `${r.name} is already applied to this day.`, future_eaten: "Food on a future day can only be planned.", empty: "This routine is empty." }[check.reason];
    return { ok: false, error: msg, reason: check.reason, ...(check.reason === "conflict" ? { planned: check.planned, eaten: check.eaten } : {}) };
  }
  const applicationId = crypto.randomUUID();
  const ids: string[] = [];
  let replaced: typeof existing = [];
  let planned = 0;
  db.transaction((tx) => {
    const d = tx as unknown as DB;
    if (input.mode === "replace") {
      replaced = existing.filter((e) => e.status === "planned");
      if (replaced.length) d.delete(t.diaryEntries).where(inArray(t.diaryEntries.id, replaced.map((e) => e.id))).run();
    }
    for (const it of r.items) {
      const id = crypto.randomUUID();
      d.insert(t.diaryEntries).values({
        id, date: input.date, meal: it.meal, sort: nextSort(d, input.date, it.meal), foodId: it.foodId, kind: it.kind, name: it.name, brand: it.brand,
        basis: it.basis, per: it.per, quantity: it.quantity, unit: it.unit, servingLabel: it.servingLabel, servingAmount: it.servingAmount,
        status: input.status, timeMs: null, createdAt: now, updatedAt: now,
      }).run();
      ids.push(id);
    }
    const active = new Set(d.select({ id: t.supplements.id }).from(t.supplements).where(isNull(t.supplements.archivedAt)).all().map((s) => s.id));
    for (const s of r.supplementIds) {
      if (!active.has(s)) continue;
      planned += d.insert(t.supplementPlans).values({ date: input.date, supplementId: s, applicationId, createdAt: now }).onConflictDoNothing().run().changes;
    }
    d.insert(t.routineApplications).values({
      id: applicationId, routineId: r.id, routineName: r.name, date: input.date, status: input.status, mode: input.mode ?? "append",
      entryIds: ids, replaced: replaced as unknown as Record<string, unknown>[], supplementIds: r.supplementIds, appliedAt: now,
    }).run();
  });
  return { ok: true, applicationId, ids, supplements: planned, replaced: replaced.length };
}

/**
 * Undo an application: removes the entries and supplement plans it added (entries you edited since are removed too)
 * and restores planned entries it replaced. Records stay for history.
 */
export function undoApplication(db: DB, applicationId: string, now = Date.now()): R<{ removed: number; restored: number }> {
  const a = db.select().from(t.routineApplications).where(eq(t.routineApplications.id, applicationId)).get();
  if (!a || a.undoneAt) return { ok: false, error: "Nothing to undo." };
  let removed = 0, restored = 0;
  db.transaction((tx) => {
    const d = tx as unknown as DB;
    if (a.entryIds.length) removed = d.delete(t.diaryEntries).where(inArray(t.diaryEntries.id, a.entryIds)).run().changes;
    d.delete(t.supplementPlans).where(eq(t.supplementPlans.applicationId, a.id)).run();
    for (const row of a.replaced as (typeof t.diaryEntries.$inferInsert)[]) restored += d.insert(t.diaryEntries).values(row).onConflictDoNothing().run().changes;
    d.update(t.routineApplications).set({ undoneAt: now }).where(eq(t.routineApplications.id, a.id)).run();
  });
  return { ok: true, removed, restored };
}
