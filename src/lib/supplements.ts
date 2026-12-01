/**
 * Supplement tracking (supplements@1). Pure rules, shared with the future iPhone app. Baseline records what YOU
 * decided to take; it never suggests a supplement, a dose or a schedule, and draws no health conclusion from it.
 *
 * - Scheduled on a date = its weekday is in the supplement's schedule (from the day it was created), or an applied
 *   routine planned it for that date.
 * - Each scheduled supplement is planned, taken (with the actual dose) or skipped. No record = still planned.
 * - Adherence = taken ÷ scheduled, over days that have passed (today counts once recorded). Unscheduled extras that
 *   you recorded are listed but do not change adherence.
 * - Nutrients per dose (optional; unknown stays null) count towards intake only for taken records of supplements with
 *   "count in nutrition" on, scaled by the actual dose when the unit is the same.
 */
import { EMPTY_NUTRIENTS, type Nutrients } from "./nutrition/nutrients";
import { weekdayOf, weekdaysText } from "./nutrition/routines";

export const SUPPLEMENT_UNITS = ["g", "mg", "µg", "IU", "ml", "capsule", "tablet", "softgel", "scoop", "drop"] as const;
export const TIMES_OF_DAY = ["morning", "midday", "evening", "night"] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];
export const TIME_LABEL: Record<TimeOfDay, string> = { morning: "Morning", midday: "Midday", evening: "Evening", night: "Night" };
export const scheduleText = (w: readonly number[]) => (w.length === 0 ? "Not scheduled (routines or by hand)" : weekdaysText(w));

export interface SupplementDef {
  id: string; name: string; brand: string | null; dose: number; unit: string; timeOfDay: TimeOfDay | null; weekdays: number[];
  nutrients: Nutrients | null; countNutrients: boolean; createdDate: string; archived: boolean;
}
export interface SupplementLog { supplementId: string; date: string; status: "taken" | "skipped"; dose: number | null; unit: string | null }
export type DayState = "planned" | "taken" | "skipped";

export const isScheduled = (s: Pick<SupplementDef, "weekdays" | "createdDate" | "archived">, date: string, planned: ReadonlySet<string> = new Set(), id = "") =>
  planned.has(id) || (!s.archived && date >= s.createdDate && s.weekdays.includes(weekdayOf(date)));

export interface ChecklistItem { supplement: SupplementDef; scheduled: boolean; state: DayState | null; log: SupplementLog | null }

/** The checklist for one day: scheduled supplements (planned, taken or skipped) plus unscheduled ones you recorded. */
export function dayChecklist(defs: readonly SupplementDef[], logs: readonly SupplementLog[], date: string, plannedIds: ReadonlySet<string>): ChecklistItem[] {
  const byId = new Map(logs.filter((l) => l.date === date).map((l) => [l.supplementId, l]));
  const out: ChecklistItem[] = [];
  for (const s of defs) {
    const scheduled = isScheduled(s, date, plannedIds, s.id);
    const log = byId.get(s.id) ?? null;
    if (!scheduled && !log) continue;
    out.push({ supplement: s, scheduled, state: log ? log.status : scheduled ? "planned" : null, log });
  }
  const order = (t: TimeOfDay | null) => (t ? TIMES_OF_DAY.indexOf(t) : TIMES_OF_DAY.length);
  return out.sort((a, b) => order(a.supplement.timeOfDay) - order(b.supplement.timeOfDay));
}

export interface Adherence { scheduled: number; taken: number; skipped: number; rate: number | null }

/** Adherence over [from, to] (days after `today` are ignored; today only counts what is recorded). */
export function adherence(def: SupplementDef, logs: readonly SupplementLog[], dates: readonly string[], today: string, plannedByDate: ReadonlyMap<string, ReadonlySet<string>>): Adherence {
  const mine = new Map(logs.filter((l) => l.supplementId === def.id).map((l) => [l.date, l]));
  let scheduled = 0, taken = 0, skipped = 0;
  for (const d of dates) {
    if (d > today) continue;
    if (!isScheduled(def, d, plannedByDate.get(d), def.id)) continue;
    const l = mine.get(d);
    if (d === today && !l) continue;
    scheduled++;
    if (l?.status === "taken") taken++;
    else if (l?.status === "skipped") skipped++;
  }
  return { scheduled, taken, skipped, rate: scheduled ? taken / scheduled : null };
}

/** Nutrients from a taken record that counts in nutrition (null when it does not count or nothing is known). */
export function takenNutrients(def: Pick<SupplementDef, "nutrients" | "countNutrients" | "dose" | "unit">, log: SupplementLog): Nutrients | null {
  if (log.status !== "taken" || !def.countNutrients || !def.nutrients) return null;
  const factor = log.dose !== null && def.dose > 0 && (log.unit ?? def.unit) === def.unit ? log.dose / def.dose : 1;
  const out = { ...EMPTY_NUTRIENTS };
  for (const k of Object.keys(out) as (keyof Nutrients)[]) { const v = def.nutrients[k]; out[k] = v === null ? null : v * factor; }
  return out;
}

/**
 * The journal's "Supplements" yes/no habit for a day, derived from the checklist (so you never log it twice):
 * 1 when every scheduled supplement is taken, 0 when all are recorded and at least one was skipped, null (not
 * logged) while any is still planned or nothing is scheduled.
 */
export function habitValue(items: readonly ChecklistItem[]): 0 | 1 | null {
  const sched = items.filter((i) => i.scheduled);
  if (!sched.length || sched.some((i) => i.state === "planned")) return null;
  return sched.every((i) => i.state === "taken") ? 1 : 0;
}
