import { and, asc, eq, gte, isNull, lte } from "drizzle-orm";
import type { DB } from "./db/client";
import * as t from "./db/schema";
import { EMPTY_NUTRIENTS, type Nutrients } from "@/lib/nutrition/nutrients";
import { adherence, dayChecklist, habitValue, takenNutrients, type ChecklistItem, type SupplementDef, type SupplementLog, type TimeOfDay } from "@/lib/supplements";
import { listHabits, setEntry } from "./journal";

/**
 * Supplement storage (supplements@1; rules in src/lib/supplements.ts). Your supplements, doses and records stay in
 * this database; nothing is sent anywhere and nothing is suggested.
 */
type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export interface SupplementInput {
  name: string; brand: string | null; dose: number; unit: string; timeOfDay: TimeOfDay | null; note: string | null; weekdays: number[];
  nutrients: Nutrients | null; countNutrients: boolean;
}

const dayOf = (ms: number, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(ms));
function toDef(r: typeof t.supplements.$inferSelect, tz: string): SupplementDef & { note: string | null; sort: number } {
  return {
    id: r.id, name: r.name, brand: r.brand, dose: r.dose, unit: r.unit, timeOfDay: r.timeOfDay, weekdays: r.weekdays ?? [], note: r.note, sort: r.sort,
    nutrients: r.nutrients ? { ...EMPTY_NUTRIENTS, ...r.nutrients } : null, countNutrients: r.countNutrients, createdDate: dayOf(r.createdAt, tz), archived: r.archivedAt !== null,
  };
}

export function listSupplements(db: DB, tz: string, includeArchived = false) {
  return db.select().from(t.supplements).where(includeArchived ? undefined : isNull(t.supplements.archivedAt)).orderBy(asc(t.supplements.sort), asc(t.supplements.name)).all().map((r) => toDef(r, tz));
}

export function createSupplement(db: DB, input: SupplementInput, now = Date.now()): R<{ id: string }> {
  const id = crypto.randomUUID();
  const sort = (db.$client.prepare("select coalesce(max(sort), -1) + 1 as n from supplements").get() as { n: number }).n;
  db.insert(t.supplements).values({ id, ...clean(input), sort, createdAt: now, updatedAt: now }).run();
  return { ok: true, id };
}
export function updateSupplement(db: DB, id: string, input: SupplementInput, now = Date.now()): R {
  const n = db.update(t.supplements).set({ ...clean(input), updatedAt: now }).where(eq(t.supplements.id, id)).run().changes;
  return n ? { ok: true } : { ok: false, error: "Supplement not found." };
}
const clean = (i: SupplementInput) => ({
  name: i.name.trim(), brand: i.brand?.trim() || null, dose: i.dose, unit: i.unit, timeOfDay: i.timeOfDay, note: i.note?.trim() || null,
  weekdays: [...new Set(i.weekdays)].filter((d) => d >= 0 && d <= 6).sort(), nutrients: i.nutrients, countNutrients: i.countNutrients && i.nutrients !== null,
});

/** Archive (stop scheduling, keep history) or restore. */
export function archiveSupplement(db: DB, id: string, archived: boolean, now = Date.now()) {
  return db.update(t.supplements).set({ archivedAt: archived ? now : null, updatedAt: now }).where(eq(t.supplements.id, id)).run().changes > 0;
}
/** Delete a supplement and its records (history included). Routines lose it; days keep their food. */
export function deleteSupplement(db: DB, id: string) {
  let n = 0;
  db.transaction((tx) => {
    n = tx.delete(t.supplements).where(eq(t.supplements.id, id)).run().changes;
    tx.delete(t.supplementLogs).where(eq(t.supplementLogs.supplementId, id)).run();
    tx.delete(t.supplementPlans).where(eq(t.supplementPlans.supplementId, id)).run();
    tx.delete(t.routineSupplements).where(eq(t.routineSupplements.supplementId, id)).run();
  });
  return n > 0;
}

const logsBetween = (db: DB, from: string, to: string): SupplementLog[] =>
  db.select().from(t.supplementLogs).where(and(gte(t.supplementLogs.date, from), lte(t.supplementLogs.date, to))).all()
    .map((l) => ({ supplementId: l.supplementId, date: l.date, status: l.status, dose: l.dose, unit: l.unit }));
function plansBetween(db: DB, from: string, to: string): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const p of db.select().from(t.supplementPlans).where(and(gte(t.supplementPlans.date, from), lte(t.supplementPlans.date, to))).all()) {
    if (!m.has(p.date)) m.set(p.date, new Set());
    m.get(p.date)!.add(p.supplementId);
  }
  return m;
}

export function checklist(db: DB, date: string, tz: string): ChecklistItem[] {
  return dayChecklist(listSupplements(db, tz, true), logsBetween(db, date, date), date, plansBetween(db, date, date).get(date) ?? new Set());
}

/**
 * Keep the journal's "Supplements" yes/no habit in step with the checklist (when that habit exists and is active),
 * so adherence shows up in journal analytics without a second manual entry. See habitValue for the rule.
 */
function syncHabit(db: DB, date: string, tz: string) {
  const habit = listHabits(db).find((h) => h.kind === "boolean" && h.name.trim().toLowerCase() === "supplements");
  if (!habit) return;
  const items = checklist(db, date, tz);
  if (!items.some((i) => i.scheduled)) return; // nothing scheduled: leave whatever you logged yourself
  setEntry(db, habit.id, date, habitValue(items));
}

/** Record taken or skipped (with the actual dose when it differs). */
export function recordSupplement(db: DB, input: { supplementId: string; date: string; status: "taken" | "skipped"; dose?: number | null; unit?: string | null }, tz: string, now = Date.now()): R {
  const s = db.select().from(t.supplements).where(eq(t.supplements.id, input.supplementId)).get();
  if (!s) return { ok: false, error: "Supplement not found." };
  const dose = input.status === "taken" ? input.dose ?? s.dose : null;
  const unit = input.status === "taken" ? input.unit ?? s.unit : null;
  db.insert(t.supplementLogs).values({ id: crypto.randomUUID(), supplementId: s.id, date: input.date, status: input.status, dose, unit, tMs: now, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: [t.supplementLogs.supplementId, t.supplementLogs.date], set: { status: input.status, dose, unit, tMs: now, updatedAt: now } }).run();
  syncHabit(db, input.date, tz);
  return { ok: true };
}
/** Undo a record: back to planned (if scheduled) or nothing. */
export function clearRecord(db: DB, supplementId: string, date: string, tz: string) {
  const n = db.delete(t.supplementLogs).where(and(eq(t.supplementLogs.supplementId, supplementId), eq(t.supplementLogs.date, date))).run().changes;
  syncHabit(db, date, tz);
  return n > 0;
}
/** Mark every scheduled supplement that is still planned as taken (planned dose). The caller confirms first. */
export function takeAllPlanned(db: DB, date: string, tz: string, now = Date.now()) {
  const todo = checklist(db, date, tz).filter((i) => i.state === "planned");
  db.transaction((tx) => {
    for (const i of todo) {
      tx.insert(t.supplementLogs).values({ id: crypto.randomUUID(), supplementId: i.supplement.id, date, status: "taken", dose: i.supplement.dose, unit: i.supplement.unit, tMs: now, createdAt: now, updatedAt: now })
        .onConflictDoNothing().run();
    }
  });
  syncHabit(db, date, tz);
  return todo.map((i) => i.supplement.id);
}

/** Nutrients from supplements taken in [from, to] that count in nutrition, per date. */
export function supplementNutrients(db: DB, from: string, to: string): Map<string, { name: string; nutrients: Nutrients }[]> {
  const out = new Map<string, { name: string; nutrients: Nutrients }[]>();
  const counting = db.select().from(t.supplements).where(eq(t.supplements.countNutrients, true)).all();
  if (!counting.length) return out;
  const defs = new Map(counting.map((r) => [r.id, toDef(r, "UTC")])); // the time zone only matters for schedules
  for (const l of logsBetween(db, from, to)) {
    const d = defs.get(l.supplementId);
    const n = d ? takenNutrients(d, l) : null;
    if (n && d) out.set(l.date, [...(out.get(l.date) ?? []), { name: d.name, nutrients: n }]);
  }
  return out;
}

/** Adherence per supplement over `dates` (oldest first), and a day-by-day grid for the history view. */
export function adherenceView(db: DB, dates: string[], today: string, tz: string) {
  const from = dates[0]!, to = dates.at(-1)!;
  const defs = listSupplements(db, tz, true);
  const logs = logsBetween(db, from, to), plans = plansBetween(db, from, to);
  return defs.filter((d) => !d.archived || logs.some((l) => l.supplementId === d.id)).map((d) => ({
    supplement: d,
    adherence: adherence(d, logs, dates, today, plans),
    days: dates.map((date) => {
      const items = dayChecklist([d], logs, date, plans.get(date) ?? new Set());
      return { date, state: items[0]?.state ?? null, scheduled: items[0]?.scheduled ?? false };
    }),
  }));
}
