/**
 * Weigh-in history projection: every weigh-in, newest day first, with the day's chosen weigh-in marked.
 * Pure and shared: the web reads its input through the server's SQLite layer (src/server/weight.ts → weightData); a future device
 * adapter reads the same rows from on-device SQLite and calls this unchanged (docs/NATIVE_MIGRATION.md).
 */
import type { DailyBasis } from "./metrics/weight-tracker";

export interface WeightHistoryEntry { key: string; tMs: number; sourceId: number; time: string; kg: number; manual: boolean; source: string; note: string | null; day: boolean }
export interface WeightHistoryDay { date: string; basis: DailyBasis; entries: WeightHistoryEntry[] }
export interface WeightHistory { totalDays: number; totalEntries: number; days: WeightHistoryDay[] }

/** The rows the projection needs (a subset of what the data layer already loads). */
export interface WeightHistoryInput {
  entries: { key: string; date: string; tMs: number; sourceId: number; kg: number; manual: boolean; source: string; note: string | null }[];
  daily: { date: string; key: string; basis: DailyBasis }[];
}

export function projectWeightHistory(data: WeightHistoryInput, timeZone: string, limitDays = 120): WeightHistory {
  const tf = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });
  const chosen = new Map(data.daily.map((d) => [d.date, d]));
  const byDate = new Map<string, WeightHistoryInput["entries"]>();
  for (const e of data.entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const dates = [...byDate.keys()].sort().reverse();
  return {
    totalDays: dates.length, totalEntries: data.entries.length,
    days: dates.slice(0, limitDays).map((date) => ({
      date, basis: chosen.get(date)!.basis,
      entries: byDate.get(date)!.map((e) => ({ key: e.key, tMs: e.tMs, sourceId: e.sourceId, time: tf.format(e.tMs), kg: e.kg, manual: e.manual, source: e.source, note: e.note, day: e.key === chosen.get(date)!.key })),
    })),
  };
}
