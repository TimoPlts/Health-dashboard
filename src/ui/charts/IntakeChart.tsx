"use client";

import { useId, useMemo, useRef, useState } from "react";

export interface IntakeDay { date: string; kcal: number | null; complete: boolean; count: number; missingKcal: number; expenditure: number | null; balance: number | null }

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const shortFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const k = (v: number) => Math.round(v).toLocaleString("en-GB");

/**
 * Daily calorie intake (one kcal axis). Solid bars = days you marked complete; hatched bars = logged but not marked
 * complete (may be partial); no bar = nothing logged (never drawn as 0). The dotted line is the wearable's energy
 * expenditure estimate on the same kcal scale; the dashed line is your target. Hover / tap a day for details.
 */
export function IntakeChart({ days, target, height = 210 }: { days: IntakeDay[]; target: number | null; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState<number | null>(null);
  const pid = useId().replace(/:/g, "");
  const W = 1000, H = height, padT = 14, padB = 4;
  const n = days.length;
  const { hi, ticks } = useMemo(() => {
    const vals = days.flatMap((d) => [d.kcal, d.expenditure]).filter((v): v is number => v !== null);
    if (target) vals.push(target);
    const max = vals.length ? Math.max(...vals) : 2000;
    const step = max > 4000 ? 1000 : 500;
    const hi = Math.ceil((max * 1.08) / step) * step;
    return { hi, ticks: Array.from({ length: Math.floor(hi / step) + 1 }, (_, i) => i * step).filter((t) => t > 0) };
  }, [days, target]);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / hi);
  const slot = W / Math.max(1, n);
  const bw = Math.max(2, Math.min(28, slot - Math.max(2, slot * 0.28)));
  const x = (i: number) => slot * i + slot / 2;
  const exp = days.map((d, i) => (d.expenditure === null ? null : `${x(i)},${y(d.expenditure)}`));
  const runs: string[][] = [];
  exp.forEach((p, i) => { if (p === null) return; if (i === 0 || exp[i - 1] === null) runs.push([]); runs.at(-1)!.push(p); });
  const pick = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !n) return;
    setIdx(Math.max(0, Math.min(n - 1, Math.floor(((clientX - r.left) / r.width) * n))));
  };
  const cur = idx !== null ? days[idx]! : null;
  const logged = days.filter((d) => d.count > 0).length;

  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-3" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-[var(--food)]" />Complete day</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] border border-[var(--food)] bg-[color-mix(in_oklab,var(--food)_30%,transparent)]" />Logged, not marked complete</li>
        <li className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dotted border-ink-2" />Fitbit expenditure (estimate)</li>
        {target && <li className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-ink-3" />Target</li>}
      </ul>
      <div className="relative pr-10"><div ref={ref} className="relative select-none" style={{ touchAction: "pan-y" }}
        onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setIdx(null)}
        role="img" aria-label={`Calorie intake over ${n} days: ${logged} days logged${target ? `, target ${k(target)} kcal` : ""}.`}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full" style={{ height: H }}>
          <defs>
            <pattern id={`h${pid}`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="color-mix(in oklab, var(--food) 22%, transparent)" /><line x1="0" y1="0" x2="0" y2="8" stroke="var(--food)" strokeWidth="3" />
            </pattern>
          </defs>
          {ticks.map((t) => <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke="var(--hairline)" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          {days.map((d, i) => d.kcal === null || d.count === 0 ? null : (
            <rect key={d.date} x={x(i) - bw / 2} y={y(d.kcal)} width={bw} height={Math.max(1, y(0) - y(d.kcal))} rx={Math.min(4, bw / 2)}
              fill={d.complete ? "var(--food)" : `url(#h${pid})`} opacity={idx === null || idx === i ? 1 : 0.55} />
          ))}
          {runs.map((r, i) => r.length > 1 ? <polyline key={i} points={r.join(" ")} fill="none" stroke="var(--ink-2)" strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            : <circle key={i} cx={r[0]!.split(",")[0]} cy={r[0]!.split(",")[1]} r={3} fill="var(--ink-2)" />)}
          {target && <line x1={0} x2={W} y1={y(target)} y2={y(target)} stroke="var(--ink-3)" strokeWidth={1.5} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />}
          {idx !== null && <line x1={x(idx)} x2={x(idx)} y1={padT} y2={H} stroke="var(--ink-4)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        </svg>
        {cur && (
          <div className="pointer-events-none absolute top-0 z-10 w-max max-w-[220px] rounded-[12px] bg-[var(--bg-elev)] px-3 py-2 text-[12px] shadow-[var(--glass-shadow)]"
            style={{ left: `${Math.min(70, Math.max(0, ((idx! + 0.5) / n) * 100 - 15))}%` }}>
            <div className="font-semibold">{dayFmt.format(Date.parse(`${cur.date}T12:00:00Z`))}</div>
            <div className="num">{cur.count === 0 ? "Not logged" : `${cur.kcal === null ? "—" : k(cur.kcal)} kcal eaten${cur.complete ? "" : " · not marked complete"}${cur.missingKcal ? ` · ${cur.missingKcal} without kcal` : ""}`}</div>
            <div className="num text-ink-3">{cur.expenditure !== null ? `Fitbit estimate ${k(cur.expenditure)} kcal` : "No expenditure estimate"}</div>
            {cur.balance !== null && <div className="num text-ink-3">Est. balance {cur.balance > 0 ? "+" : "−"}{k(Math.abs(cur.balance))} kcal</div>}
          </div>
        )}
      </div>
        {ticks.map((t) => <span key={t} className="num pointer-events-none absolute right-0 -translate-y-1/2 text-[10px] text-ink-3" style={{ top: `${(y(t) / H) * 100}%` }}>{k(t)}</span>)}
      </div>
      <div className="mt-1 flex justify-between pr-10 text-[10px] text-ink-3">
        <span>{n ? shortFmt.format(Date.parse(`${days[0]!.date}T12:00:00Z`)) : ""}</span><span>{n ? shortFmt.format(Date.parse(`${days[n - 1]!.date}T12:00:00Z`)) : ""}</span>
      </div>
    </div>
  );
}
