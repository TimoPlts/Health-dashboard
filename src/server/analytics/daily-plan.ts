import type { DB } from "../db/client";
import { activeApplications, listRoutines, type RoutineView } from "../food/routines";
import { checklist, listSupplements } from "../supplements";
import { assignedRoutine } from "@/lib/nutrition/routines";
import type { SupplementDef } from "@/lib/supplements";

/** Read models for daily routines and supplements (Nutrition, Today, and their own pages). Plain data only. */
export const routineSummary = (r: RoutineView) => ({
  id: r.id, name: r.name, favourite: r.favourite, weekdays: r.weekdays, foods: r.items.length, supplements: r.supplementIds.length,
  kcal: r.totals.values.kcal, protein: r.totals.values.protein, carbs: r.totals.values.carbs, fat: r.totals.values.fat, missingKcal: r.totals.missing.kcal,
});

/** Routines, the one assigned to this date's weekday, and the ones already applied to the date. */
export function routineContext(db: DB, date: string) {
  const all = listRoutines(db);
  const routines = all.map(routineSummary);
  const assigned = assignedRoutine(routines, date);
  const applied = activeApplications(db, date).map((a) => ({ id: a.routineId, name: a.routineName }));
  return { routines, assigned, applied };
}

export const supplementView = (s: SupplementDef & { note?: string | null }) => ({
  id: s.id, name: s.name, brand: s.brand, dose: s.dose, unit: s.unit, timeOfDay: s.timeOfDay, note: s.note ?? null, weekdays: s.weekdays, nutrients: s.nutrients, countNutrients: s.countNutrients, archived: s.archived,
});

/** The day's supplement checklist, plus counts for compact rows. */
export function supplementDay(db: DB, date: string, tz: string) {
  const rows = checklist(db, date, tz).map((i) => ({ supplement: supplementView(i.supplement), scheduled: i.scheduled, state: i.state, dose: i.log?.dose ?? null, unit: i.log?.unit ?? null }));
  const scheduled = rows.filter((r) => r.scheduled);
  return { rows, scheduled: scheduled.length, taken: scheduled.filter((r) => r.state === "taken").length, any: listSupplements(db, tz).length > 0 };
}
