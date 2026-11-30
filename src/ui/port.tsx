"use client";

import { createContext, useContext, type ReactNode } from "react";
import { WEIGHT_ERRORS, type MorningWeightResult, type WeightCommands } from "@/lib/port";

/**
 * Commands of the DataPort (src/lib/port.ts) as used from the browser.
 * The web app needs no provider: components fall back to the HTTP adapter below, which calls the existing API routes.
 * A future device build wraps the app in <PortProvider> with commands that write to on-device SQLite instead.
 */
export const httpWeightCommands: WeightCommands = {
  async logMorning(input): Promise<MorningWeightResult> {
    const r = await fetch("/api/weight", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "morning", ...input }) });
    const j = (await r.json().catch(() => ({}))) as { action?: "created" | "updated" | "linked"; error?: string };
    return r.ok && j.action ? { ok: true, action: j.action } : { ok: false, error: j.error ?? WEIGHT_ERRORS.failed };
  },
};

const PortContext = createContext<{ weight?: WeightCommands } | null>(null);
export function PortProvider({ value, children }: { value: { weight?: WeightCommands }; children: ReactNode }) {
  return <PortContext.Provider value={value}>{children}</PortContext.Provider>;
}
export const useWeightCommands = (): WeightCommands => useContext(PortContext)?.weight ?? httpWeightCommands;
