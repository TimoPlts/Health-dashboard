"use client";
/**
 * Week strip (rc.5, Concept D): Monday–Sunday around the shown day. Tap a day to show it; the indicator under each day
 * is explained by a legend line and can be changed there (Calories, Protein, Weigh-ins). Missing data shows nothing.
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Icon } from "./icons";
import { cx } from "./kit";
import { arcPath } from "./food/ProgressRing";
import type { WeekStripView } from "@/server/week-strip";

/** Day ring (rc.12): solid track and a continuous arc from 12 o'clock, drawn from the value (as ProgressRing). */
function DayRing({ fraction }: { fraction: number }) {
  const f = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;
  const arc = { fill: "none", stroke: "var(--ink-3)", strokeWidth: 2.4, "data-fraction": f.toFixed(3) };
  return (
    <svg className="pointer-events-none absolute inset-0" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r={16} fill="none" stroke="var(--track)" strokeWidth="2.4" />
      {f >= 0.9999 ? <circle cx="18" cy="18" r={16} {...arc} /> : f > 0 ? <path d={arcPath(18, 16, f)} {...arc} /> : null}
    </svg>
  );
}

export function WeekStrip({ w }: { w: WeekStripView }) {
  const path = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const href = (d: string) => { const p = new URLSearchParams(params); if (d === w.today) p.delete("date"); else p.set("date", d); const q = p.toString(); return q ? `${path}?${q}` : path; };
  async function choose(id: string) {
    setBusy(true);
    await fetch("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ weekStrip: id }) }).catch(() => null);
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="mb-3">
      <nav aria-label="Days of this week" className="-mx-1 grid grid-cols-7">
        {w.days.map((d) => {
          const sel = d.date === w.date, isToday = d.date === w.today;
          const inner = (
            <>
              <span className={cx("text-[11px] font-semibold", isToday && !sel ? "text-tint" : "text-ink-3")}>{d.letter}</span>
              <span className={cx("num relative grid size-9 place-items-center rounded-full text-[15px] font-semibold", sel ? "bg-tint text-on-tint" : d.future ? "text-ink-4" : "text-ink")}>
                {!sel && d.fraction !== null && <DayRing fraction={d.fraction} />}
                {d.day}
              </span>
              <span aria-hidden="true" className={cx("size-1 rounded-full", d.dot ? (sel ? "bg-tint" : "bg-ink-3") : "bg-transparent")} />
            </>
          );
          return d.future
            ? <span key={d.date} className="flex flex-col items-center gap-1 py-1" aria-disabled="true" title={d.title}>{inner}</span>
            : <Link key={d.date} href={href(d.date)} scroll={false} aria-current={sel ? "date" : undefined} aria-label={d.title} className="pressable flex flex-col items-center gap-1 rounded-[12px] py-1">{inner}</Link>;
        })}
      </nav>
      <div className="mt-1 flex items-center justify-between gap-2 px-1">
        {w.legend ? (
          <details className="group relative min-w-0">
            <summary className="flex cursor-pointer list-none items-center gap-1 truncate text-[12.5px] text-ink-3 [&::-webkit-details-marker]:hidden">
              {w.legend}<Icon name="chevronRight" size={12} strokeWidth={2.6} className="shrink-0 rotate-90" />
            </summary>
            <div role="menu" aria-label="Show in the week strip" className="liquid liquid-thick absolute top-6 left-0 z-40 w-52 overflow-hidden rounded-[14px] py-1">
              {w.options.map((o) => (
                <button key={o.id} role="menuitemradio" aria-checked={o.id === w.indicator} disabled={busy} onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; void choose(o.id); }}
                  className="hoverable flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[15px]">
                  {o.label}{o.id === w.indicator && <span className="text-tint"><Icon name="check" size={16} strokeWidth={2.6} /></span>}
                </button>
              ))}
            </div>
          </details>
        ) : <span />}
        <span className="flex shrink-0 items-center gap-1">
          <Link href={href(w.prev)} scroll={false} aria-label="Previous week" className="pressable hit grid size-7 place-items-center rounded-full text-ink-2"><Icon name="chevronLeft" size={16} strokeWidth={2.4} /></Link>
          {w.next ? <Link href={href(w.next)} scroll={false} aria-label="Next week" className="pressable hit grid size-7 place-items-center rounded-full text-ink-2"><Icon name="chevronRight" size={16} strokeWidth={2.4} /></Link>
            : <span className="grid size-7 place-items-center text-ink-4 opacity-40" aria-hidden="true"><Icon name="chevronRight" size={16} strokeWidth={2.4} /></span>}
        </span>
      </div>
    </div>
  );
}
