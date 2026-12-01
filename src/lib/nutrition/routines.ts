/**
 * Daily routines (routines@1): a named full day of food and supplements that you apply to a date in one action.
 * Pure rules, shared with the future iPhone app:
 * - items carry a value snapshot (like diary entries), so applying is predictable and editing a routine never
 *   changes days already logged;
 * - applying adds planned food by default (not eaten); eaten only on request and never for a future day;
 * - a day that already has food is never changed silently: you choose append, replace planned, or cancel;
 *   eaten entries are never replaced;
 * - the same routine applied to the same day twice is refused unless you confirm;
 * - a day is never marked complete by a routine; supplements are planned, never marked taken.
 */
import { entryNutrients, type Basis, type Unit } from "./diary";
import { sumNutrients, type NutrientTotals, type Nutrients } from "./nutrients";

export interface RoutineItem {
  meal: string; foodId: string | null; kind: "food" | "recipe" | "quick"; name: string; brand: string | null;
  basis: Basis; per: Nutrients; quantity: number; unit: Unit; servingLabel: string | null; servingAmount: number | null;
}
export type ApplyMode = "append" | "replace";
export type ApplyStatus = "eaten" | "planned";

/** Totals of a routine (from its snapshots). */
export const routineTotals = (items: readonly RoutineItem[]): NutrientTotals =>
  sumNutrients(items.map((i) => entryNutrients({ basis: i.basis, per: i.per, quantity: i.quantity, unit: i.unit, servingAmount: i.servingAmount })));

/** 0 = Sunday … 6 = Saturday, for a civil date "YYYY-MM-DD". */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
/** Monday-first order for display. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
/** "Mon · Wed · Fri", or "Every day". */
export const weekdaysText = (w: readonly number[]) => (w.length === 7 ? "Every day" : WEEK_ORDER.filter((d) => w.includes(d)).map((d) => WEEKDAY_SHORT[d]).join(" · "));

/** The routine assigned to the weekday of `date`, if any. */
export function assignedRoutine<R extends { weekdays: readonly number[] }>(routines: readonly R[], date: string): R | null {
  const d = weekdayOf(date);
  return routines.find((r) => r.weekdays.includes(d)) ?? null;
}

/** A weekday belongs to one routine: assigning it to `id` removes it from the others. Returns the new assignment. */
export function reassignWeekdays<R extends { id: string; weekdays: readonly number[] }>(routines: readonly R[], id: string, weekdays: readonly number[]): Map<string, number[]> {
  const want = new Set(weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  const out = new Map<string, number[]>();
  for (const r of routines) out.set(r.id, r.id === id ? [...want].sort() : r.weekdays.filter((d) => !want.has(d)));
  return out;
}

export type ApplyCheck =
  | { ok: true }
  | { ok: false; reason: "future_eaten" }
  | { ok: false; reason: "conflict"; planned: number; eaten: number }
  | { ok: false; reason: "duplicate" }
  | { ok: false; reason: "empty" };

/**
 * Whether a routine may be applied now, before anything is written. `mode` is the choice you made after seeing a
 * conflict (undefined = not asked yet); `force` confirms applying the same routine to the same day again.
 */
export function checkApply(input: {
  items: number; supplements: number; date: string; today: string; status: ApplyStatus; mode?: ApplyMode; force?: boolean;
  existing: { planned: number; eaten: number }; alreadyApplied: boolean;
}): ApplyCheck {
  if (input.items + input.supplements === 0) return { ok: false, reason: "empty" };
  if (input.status === "eaten" && input.date > input.today) return { ok: false, reason: "future_eaten" };
  if (input.alreadyApplied && !input.force) return { ok: false, reason: "duplicate" };
  if (input.existing.planned + input.existing.eaten > 0 && !input.mode) return { ok: false, reason: "conflict", ...input.existing };
  return { ok: true };
}
