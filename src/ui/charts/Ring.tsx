import type { ReactNode } from "react";
import { arcPath } from "../food/ProgressRing";

/**
 * Score ring (recovery, sleep, goals, cardio). rc.12: drawn like the nutrition rings (rc.10, ProgressRing): a solid
 * track and one continuous arc computed from the value, clockwise from 12 o'clock, flat ends so every percentage is
 * exact, a complete circle from 99.99 %. No dash pattern, no draw-in animation, no script: correct on first paint.
 * A null value (no data, calibrating, no target) is the smooth neutral track alone, never dots and never a filled zero.
 * Colour, gradient and glow are unchanged.
 */
export function Ring({ value, max = 100, color, size = 112, stroke = 11, children, label, fluid }: {
  value: number | null; max?: number; color: string; size?: number; stroke?: number; children?: ReactNode; label: string;
  /** Shrink to the available width (up to `size`), e.g. three rings side by side on a small phone. */
  fluid?: boolean;
}) {
  const r = (size - stroke) / 2, m = size / 2;
  const f = value === null || !Number.isFinite(value) || max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  const id = `rg-${label.replace(/\W/g, "")}`;
  const arc = { fill: "none", stroke: `url(#${id})`, strokeWidth: stroke, strokeLinecap: "butt" as const, "data-fraction": f.toFixed(3),
    style: { filter: `drop-shadow(0 0 8px color-mix(in oklab, ${color} 40%, transparent))` } };
  return (
    <div className={`relative grid place-items-center ${fluid ? "w-full" : "shrink-0"}`} style={fluid ? { maxWidth: size, aspectRatio: "1" } : { width: size, height: size }} role="img" aria-label={label}>
      <svg width={fluid ? "100%" : size} height={fluid ? "100%" : size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor={`color-mix(in oklab, ${color} 70%, white)`} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        <circle cx={m} cy={m} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        {f >= 0.9999 ? <circle cx={m} cy={m} r={r} {...arc} /> : f > 0 ? <path d={arcPath(m, r, f)} {...arc} /> : null}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/** Horizontal meter with optional target tick (e.g. sleep vs need). */
export function Meter({ value, max, color, target, label }: { value: number | null; max: number; color: string; target?: number; label: string }) {
  const pct = value === null ? 0 : Math.max(0, Math.min(1, value / max)) * 100;
  return (
    <div className="relative h-2 w-full rounded-full bg-[var(--track)]" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value ?? undefined}>
      {value !== null && <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />}
      {target !== undefined && <div className="absolute -top-1 h-4 w-[2px] rounded-full bg-ink-2" style={{ left: `calc(${Math.min(100, (target / max) * 100)}% - 1px)` }} />}
    </div>
  );
}
