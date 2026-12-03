/**
 * Customisable Today dashboard: which cards exist, their default order, and how a saved preference is resolved
 * against the current card list. Pure (shared by server, client and the future iOS app).
 */
export const TODAY_CARDS = [
  { id: "hero", label: "Recovery, sleep & load", hint: "Readiness with recovery, sleep and load" },
  { id: "weight", label: "Weight", hint: "Weigh-in card (the quick action is always at the top)" },
  { id: "nutrition", label: "Nutrition", hint: "Calories and macros eaten, add food" },
  { id: "water", label: "Water (separate card)", hint: "Otherwise water is a row in the Nutrition card" },
  { id: "supplements", label: "Supplements", hint: "Full checklist (the quick action is always at the top)" },
  { id: "goals", label: "Goals", hint: "Today's and this week's progress" },
  { id: "lastNight", label: "Last night", hint: "Time asleep and stages" },
  { id: "favorites", label: "Favourite metrics", hint: "The measurements you pick" },
  { id: "vitals", label: "Vitals", hint: "Resting HR, HRV, breathing, SpO₂, temperature" },
  { id: "activity", label: "Activity", hint: "Steps, energy, zone minutes" },
  { id: "journal", label: "Journal", hint: "Quick daily habit entry" },
  { id: "workouts", label: "Today's training", hint: "Planned session and recorded workouts" },
] as const;
export type TodayCardId = (typeof TODAY_CARDS)[number]["id"];
export const isTodayCard = (v: unknown): v is TodayCardId => typeof v === "string" && TODAY_CARDS.some((c) => c.id === v);

export interface TodayLayout { order: TodayCardId[]; hidden: TodayCardId[]; favorites: string[] }
export const DEFAULT_FAVORITES = ["steps", "sleep_asleep", "hrv", "resting_hr"];
export const MAX_FAVORITES = 8;
/**
 * Recommended layout (v0.9.1, docs/UX_ARCHITECTURE.md): answers "how am I doing" and "what do I do today" — overview,
 * morning weight, food (with water), today's training, journal check-in. Detail cards are available but off by default,
 * because Health and Progress show them. A saved layout is always kept.
 */
export const DEFAULT_ORDER: TodayCardId[] = ["hero", "weight", "nutrition", "supplements", "workouts", "journal", "lastNight", "water", "goals", "activity", "vitals", "favorites"];
// rc.5: weight, water and supplements are quick actions at the top of Today, so their full cards start hidden.
export const DEFAULT_LAYOUT: TodayLayout = { order: DEFAULT_ORDER, hidden: ["weight", "supplements", "lastNight", "water", "goals", "activity", "vitals", "favorites"], favorites: DEFAULT_FAVORITES };

/**
 * Resolve a saved layout: unknown ids are dropped, duplicates removed, and cards added in later versions are
 * appended at the end, so they are never lost and your saved order is never shuffled. Favourites are limited to known metric ids.
 */
export function resolveLayout(saved: Partial<TodayLayout> | null | undefined, knownMetricIds: Set<string>): TodayLayout {
  const order = [...new Set((saved?.order ?? []).filter(isTodayCard))];
  for (const c of DEFAULT_LAYOUT.order) if (!order.includes(c)) order.push(c); // new cards go last; your order is kept
  const hidden = [...new Set((saved?.hidden ?? DEFAULT_LAYOUT.hidden).filter(isTodayCard))];
  const favorites = [...new Set((saved?.favorites ?? DEFAULT_FAVORITES).filter((id) => knownMetricIds.has(id)))].slice(0, MAX_FAVORITES);
  return { order, hidden, favorites };
}
