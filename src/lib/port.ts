/**
 * DataPort: the data access seam between screens and storage (docs/NATIVE_MIGRATION.md §2, docs/ARCHITECTURE.md).
 *
 * Every method is async, so one interface fits both
 *  - the Windows web app: reads run in Server Components against the server's SQLite database (src/server/port.ts), commands from
 *    the browser travel over the existing API routes (src/ui/port.tsx);
 *  - a future iPhone app: both run against on-device SQLite (Capacitor), with no server.
 * Deliberately small: it grows one screen at a time as screens are migrated. Types only, portable (src/lib).
 */
import type { WeightHistory } from "./weight-history";

export interface MorningWeightInput { date: string; kg: number; note: string | null }
export type MorningWeightResult = { ok: true; action: "created" | "updated" | "linked" } | { ok: false; error: string };

export interface WeightReads {
  /** Every weigh-in, newest day first (read-only screen: /weight/history). */
  history(): Promise<WeightHistory>;
}
export interface WeightCommands {
  /** Log or correct the day's morning weigh-in; never duplicates (see src/server/weight.ts → logMorningWeight). */
  logMorning(input: MorningWeightInput): Promise<MorningWeightResult>;
}

export interface DataPort {
  weight: WeightReads & WeightCommands;
}

/** User-facing messages, shared by every adapter so the web and the device say the same thing. */
export const WEIGHT_ERRORS = { future: "That date is in the future.", range: "Weight out of range.", failed: "Could not save" } as const;
