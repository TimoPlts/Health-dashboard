import type { DB } from "./db/client";
import { getSettings, setSetting } from "./settings";
import { effectiveFlags, modeOf, normalizeFlags, presetFor, tabsFor, type FeatureFlags, type Mode } from "@/lib/features";

/** The person's feature choices (lib/features.ts) as the pages and the tab bar need them. */
export function featureState(db: DB) {
  const s = getSettings(db).features;
  const on = effectiveFlags(s);
  return { configured: !!s, mode: (s?.mode ?? "health") as Mode, on, tabs: tabsFor(on) };
}
export const featureOn = (db: DB, key: keyof FeatureFlags) => featureState(db).on[key];

/** Applies a preset, or changes individual features (invalid combinations are corrected). Never deletes data. */
export function saveFeatures(db: DB, input: { mode: Exclude<Mode, "custom"> } | { on: Partial<FeatureFlags> }) {
  const next = "mode" in input ? presetFor(input.mode) : (() => { const on = normalizeFlags({ ...featureState(db).on, ...input.on }); return { mode: modeOf(on), on }; })();
  setSetting(db, "features", next);
  return featureState(db);
}
