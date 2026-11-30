/**
 * Back links. Detail pages go back to their hub tab (docs/UX_ARCHITECTURE.md). A page opened from a Today card gets
 * `?from=today` and then goes back to Today instead, as Journal and Goals did before v0.9.1. Only the fixed value
 * "today" is recognised, so the parameter can never point anywhere else.
 */
export interface BackTarget { href: string; label: string }
export const TODAY_BACK: BackTarget = { href: "/", label: "Today" };

export function backTo(from: string | string[] | undefined, hub: BackTarget): BackTarget {
  return from === "today" ? TODAY_BACK : hub;
}

/** A link from a Today card: adds `from=today` (and keeps the other parameters). */
export function fromToday(path: string, params: Record<string, string | undefined> = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) p.set(k, v);
  p.set("from", "today");
  return `${path}?${p.toString()}`;
}
