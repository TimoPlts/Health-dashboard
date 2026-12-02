/**
 * Which parts of Baseline a person uses (features@1). Pure and shared by the Windows app and the iPhone app.
 *
 * Separate concepts, kept apart on purpose:
 *  - preferences (this module): what the person wants to see; stored as the `features` setting;
 *  - provider connection (provider_connections): whether Google is connected right now;
 *  - data availability (the read models): whether measurements exist.
 * Turning a feature off only hides it: no data is ever deleted, and turning it back on shows everything again.
 * A temporarily disconnected Google account never hides previously synced data.
 * Not configured (existing installations, the Windows app) means everything stays on, exactly as before.
 */

export const FEATURE_KEYS = ["wearable", "training", "nutrition", "routines", "supplements", "hydration", "weight", "journal", "goals"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureFlags = Record<FeatureKey, boolean>;
export type Mode = "health" | "nutrition" | "lifestyle" | "custom";
export interface FeatureSettings { mode: Mode; on: FeatureFlags }

export const FEATURE_INFO: Record<FeatureKey, { label: string; detail: string }> = {
  wearable: { label: "Health from a wearable", detail: "Recovery, sleep, heart rate, vitals and training load from Google Health (Fitbit and other compatible devices)" },
  training: { label: "Training", detail: "Training planner, workouts and labels; heart-rate parts need a wearable" },
  nutrition: { label: "Nutrition", detail: "Food diary, barcode scanning, generic foods, recipes, targets and trends" },
  routines: { label: "Daily routines", detail: "Apply a saved day of meals in one tap (needs Nutrition)" },
  supplements: { label: "Supplements", detail: "Checklist, history and adherence" },
  hydration: { label: "Hydration", detail: "Water through the day" },
  weight: { label: "Weight", detail: "Morning weight, trend, phases and goal" },
  journal: { label: "Journal and habits", detail: "Daily habits you log in a few taps" },
  goals: { label: "Goals and reports", detail: "Daily and weekly targets, weekly reports" },
};

const all = (v: boolean): FeatureFlags => Object.fromEntries(FEATURE_KEYS.map((k) => [k, v])) as FeatureFlags;
export const ALL_ON: FeatureFlags = all(true);

/** Starting points, not permanent modes: everything can be changed later in Settings. */
export const PRESETS: Record<Exclude<Mode, "custom">, { label: string; detail: string; on: FeatureFlags }> = {
  health: { label: "Health & fitness", detail: "For people with a compatible wearable: recovery, sleep, training, nutrition, weight and progress.", on: ALL_ON },
  nutrition: {
    label: "Nutrition & weight", detail: "Calorie and macro tracking with barcode scanning, routines, supplements, water and weight.",
    on: { ...all(false), nutrition: true, routines: true, supplements: true, hydration: true, weight: true },
  },
  lifestyle: {
    label: "Fitness & lifestyle", detail: "No wearable needed: training plans, nutrition, weight, routines, supplements, water, goals and habits.",
    on: { ...all(true), wearable: false },
  },
};

/** Removes impossible combinations: daily routines apply foods, so they need Nutrition. Everything else stands alone. */
export function normalizeFlags(on: Partial<FeatureFlags>): FeatureFlags {
  const f = { ...ALL_ON, ...Object.fromEntries(Object.entries(on).filter(([k, v]) => (FEATURE_KEYS as readonly string[]).includes(k) && typeof v === "boolean")) } as FeatureFlags;
  if (!f.nutrition) f.routines = false;
  return f;
}
export function presetFor(mode: Exclude<Mode, "custom">): FeatureSettings { return { mode, on: { ...PRESETS[mode].on } }; }
/** The mode that exactly matches these flags, or "custom". */
export function modeOf(on: FeatureFlags): Mode {
  for (const [m, p] of Object.entries(PRESETS)) if (FEATURE_KEYS.every((k) => p.on[k] === on[k])) return m as Mode;
  return "custom";
}

/** The flags in effect. `null` (never configured: existing installations) = everything on. */
export const effectiveFlags = (s: FeatureSettings | null | undefined): FeatureFlags => (s ? normalizeFlags(s.on) : ALL_ON);

export type TabId = "today" | "health" | "training" | "nutrition" | "weight" | "progress";
/**
 * Bottom navigation: Today and Progress always; Health with a wearable; Training and Nutrition when on; a Weight tab
 * only when there is room and nothing else carries it (Nutrition & weight: Today · Nutrition · Weight · Progress).
 * Never more than five tabs, never an empty one: everything else stays reachable from Today, Progress and Settings.
 */
export function tabsFor(on: FeatureFlags): TabId[] {
  const t: TabId[] = ["today"];
  if (on.wearable) t.push("health");
  if (on.training) t.push("training");
  if (on.nutrition) t.push("nutrition");
  if (on.weight && !on.wearable && !on.training) t.push("weight");
  t.push("progress");
  return t;
}

/** The feature a page belongs to (`null` = always available). Longest prefix wins. */
const ROUTES: [string, FeatureKey][] = [
  ["/health", "wearable"], ["/sleep", "wearable"], ["/monitor", "wearable"], ["/timeline", "wearable"], ["/metric", "wearable"],
  ["/body", "wearable"], ["/cardio", "wearable"], ["/trends", "wearable"],
  ["/training", "training"],
  ["/nutrition/routines", "routines"], ["/nutrition/supplements", "supplements"], ["/nutrition", "nutrition"],
  ["/weight", "weight"], ["/journal", "journal"], ["/goals", "goals"], ["/reports", "goals"],
];
export function featureForPath(pathname: string): FeatureKey | null {
  const p = pathname.split("?")[0]!.replace(/\/+$/, "") || "/";
  let best: [string, FeatureKey] | null = null;
  for (const r of ROUTES) if ((p === r[0] || p.startsWith(`${r[0]}/`)) && (!best || r[0].length > best[0].length)) best = r;
  return best ? best[1] : null;
}

/** Validates a stored value (anything malformed → not configured, i.e. everything on). */
export function normaliseFeatureSettings(v: unknown): FeatureSettings | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { mode?: unknown; on?: unknown };
  if (!o.on || typeof o.on !== "object") return null;
  const on = normalizeFlags(o.on as Partial<FeatureFlags>);
  return { mode: modeOf(on), on };
}
