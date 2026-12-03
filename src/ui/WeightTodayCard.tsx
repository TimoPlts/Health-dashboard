"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { QuickLogData } from "@/server/analytics/weight";
import { Icon } from "./icons";
import { cx } from "./kit";
import { WeightQuickLog } from "./WeightQuickLog";

const fmt1 = (v: number) => v.toFixed(1);
const parse = (s: string) => { const n = Number(s.replace(",", ".").trim()); return Number.isFinite(n) ? n : NaN; };

/**
 * Morning weight on Today, as small as it can be:
 * - logged today → one line with the value and Edit;
 * - not logged → one row: − value + and Save (prefilled with your last weight, ± 0.1 kg).
 * Other days, notes and corrections open the full quick log in place. One tap to save, as before.
 */
export function WeightTodayCard({ q }: { q: QuickLogData }) {
  const router = useRouter();
  const today = q.recent[q.today];
  const [expanded, setExpanded] = useState(false);
  const [value, setValue] = useState(q.lastKg !== null ? fmt1(q.lastKg) : "");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const kg = parse(value);
  const valid = kg >= 25 && kg <= 350;
  if (expanded) return <div className="flex flex-col gap-2"><WeightQuickLog q={q} compact showLink={false} /><button type="button" onClick={() => setExpanded(false)} className="pressable self-center text-[13px] font-semibold text-ink-3">Done</button></div>;
  if (today) {
    return (
      <div className="flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-full bg-[color-mix(in_oklab,var(--body)_14%,transparent)] text-[var(--body)]"><Icon name="check" size={18} strokeWidth={2.6} /></span>
        <span className="min-w-0 flex-1">
          <span className="num block text-[20px] font-bold leading-tight">{fmt1(today.kg)} <span className="text-[13px] font-semibold text-ink-3">kg</span></span>
          <span className="block text-[12.5px] text-ink-3">Logged at {today.time}{today.manual ? "" : ` · ${today.source}`}</span>
        </span>
        <button type="button" onClick={() => setExpanded(true)} className="pressable h-9 rounded-full bg-[var(--fill-2)] px-3.5 text-[13px] font-semibold">Edit</button>
      </div>
    );
  }
  const step = (d: number) => { const base = Number.isFinite(kg) ? kg : q.lastKg ?? 70; setValue(fmt1(Math.round((base + d) * 10) / 10)); setMsg(null); };
  const save = () => start(async () => {
    const r = await fetch("/api/weight", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "morning", date: q.today, kg: Math.round(kg * 100) / 100, note: null }) });
    if (!r.ok) { setMsg(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Could not save"); return; }
    router.refresh();
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => step(-0.1)} aria-label="Decrease by 0.1 kg" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-[var(--fill-2)] text-[22px] font-semibold text-ink-2">−</button>
        <label className="flex min-w-0 flex-1 items-baseline justify-center gap-1">
          <input inputMode="decimal" enterKeyHint="done" aria-label="Weight in kilograms" value={value} placeholder="—" onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => { setValue(e.target.value); setMsg(null); }} onKeyDown={(e) => { if (e.key === "Enter" && valid) save(); }}
            className="num w-[4.4ch] min-w-0 bg-transparent text-center text-[30px] leading-none font-bold tracking-[-0.03em] outline-none placeholder:text-ink-4 focus-visible:underline focus-visible:decoration-[var(--body)] focus-visible:decoration-2 focus-visible:underline-offset-8" />
          <span className="text-[14px] font-semibold text-ink-3">kg</span>
        </label>
        <button type="button" onClick={() => step(0.1)} aria-label="Increase by 0.1 kg" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-[var(--fill-2)] text-[22px] font-semibold text-ink-2">+</button>
        <button type="button" disabled={!valid || pending} onClick={save} className={cx("pressable h-11 shrink-0 rounded-full bg-tint px-4 text-[15px] font-semibold text-on-tint disabled:opacity-50")}>{pending ? "…" : "Save"}</button>
      </div>
      <div className="flex items-center justify-between px-1 text-[12.5px]">
        <span className="text-ink-3">Not logged yet today</span>
        <span className="flex gap-3">
          <button type="button" onClick={() => setExpanded(true)} className="pressable font-semibold text-ink-2">Other day or note</button>
          <Link href="/weight" transitionTypes={["nav-forward"]} className="pressable font-semibold text-ink-2">Trend ›</Link>
        </span>
      </div>
      {msg && <p role="alert" className="text-center text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{msg}</p>}
    </div>
  );
}
