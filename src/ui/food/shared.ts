import type { Nutrients } from "@/lib/nutrition/nutrients";

export async function post<T = Record<string, unknown>>(url: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string; data: Record<string, unknown> }> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) return { ok: false, error: typeof data.error === "string" ? data.error : "Something went wrong.", data };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "No connection to Baseline.", data: {} };
  }
}

export const parseNum = (s: string): number | null => {
  const t = s.replace(",", ".").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
export const kcalText = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Math.round(v).toLocaleString("en-GB"));
export const gText = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? "—" : v.toFixed(v < 10 && digits === 0 ? 1 : digits).replace(/\.0$/, ""));
export const unitLabel = (unit: "g" | "ml" | "serving", qty: number, servingLabel: string | null) =>
  unit === "serving" ? `${qty === 1 ? "" : `${trimNum(qty)} × `}${servingLabel ?? "serving"}` : `${trimNum(qty)} ${unit}`;
export const trimNum = (v: number) => (Math.round(v * 10) / 10).toString();
export const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const MISSING_LABEL: Partial<Record<keyof Nutrients, string>> = { kcal: "calories", protein: "protein", carbs: "carbs", fat: "fat", fibre: "fibre", sugars: "sugars", satFat: "saturated fat", salt: "salt" };

export const fieldCls = "num h-11 w-full min-w-0 rounded-[12px] bg-[var(--fill-2)] px-3 text-[16px] outline-none focus-visible:shadow-[0_0_0_2px_var(--ink-3)]";
export const primaryBtn = "pressable flex h-12 items-center justify-center gap-1.5 rounded-full bg-tint px-5 text-[16px] font-semibold text-on-tint disabled:opacity-40";
export const secondaryBtn = "pressable inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold";
export const chipCls = (on: boolean) => `pressable rounded-full px-3 py-1.5 text-[13px] font-semibold ${on ? "bg-tint text-on-tint" : "bg-[var(--fill-2)] text-ink-2"}`;
