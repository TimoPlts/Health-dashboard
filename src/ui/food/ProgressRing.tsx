/**
 * Nutrition progress ring (rc.10): a solid track with one continuous arc on top, starting at 12 o'clock and running
 * clockwise to exactly `fraction` of the circle (1 % fills 1 %, 37 % fills 37 %, ≥ 100 % the whole circle).
 * - The arc is an SVG arc path computed from the value: no dash pattern, no animation state, nothing that waits for
 *   scripts, so it is right on the first paint and on every update (log, edit, delete) on every browser.
 * - Flat ends, so small values are exact (rounded ends would turn 1 % into a dot).
 * - `fraction` null (no target) or 0: only the track. From 99.99 % a full circle (no gap, no empty arc).
 */
import type { ReactNode } from "react";

/** The share a ring shows: eaten ÷ target (not capped here; the ring caps the drawing at 100 %). No target → null. */
export function ringFraction(eaten: number | null, target: number | null): number | null {
  return target !== null && target > 0 ? (eaten ?? 0) / target : null;
}

/** The arc path for a fraction 0 < f < 1 of a circle (centre m, radius r), clockwise from the top. */
export function arcPath(m: number, r: number, f: number): string {
  const a = 2 * Math.PI * f;
  const x = m + r * Math.sin(a), y = m - r * Math.cos(a);
  return `M ${m} ${m - r} A ${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)}`;
}

export function ProgressRing({ fraction, color, size, stroke, label, children, fluid }: {
  fraction: number | null; color: string; size: number; stroke: number; label: string; children?: ReactNode;
  /** Shrink to the available width (up to `size`), e.g. three rings side by side on a small phone. */
  fluid?: boolean;
}) {
  const r = (size - stroke) / 2, m = size / 2;
  const f = fraction === null || !Number.isFinite(fraction) ? 0 : Math.max(0, Math.min(1, fraction));
  return (
    <div className={`relative grid place-items-center ${fluid ? "w-full" : "shrink-0"}`} style={fluid ? { maxWidth: size, aspectRatio: "1" } : { width: size, height: size }} role="img" aria-label={label}>
      <svg width={fluid ? "100%" : size} height={fluid ? "100%" : size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={m} cy={m} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        {/* From 99.99 % the arc's end point meets its start, where SVG would draw nothing: draw the full circle. */}
        {f >= 0.9999 ? <circle cx={m} cy={m} r={r} fill="none" stroke={color} strokeWidth={stroke} data-fraction="1.000" />
          : f > 0 ? <path d={arcPath(m, r, f)} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="butt" data-fraction={f.toFixed(3)} />
          : null}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
