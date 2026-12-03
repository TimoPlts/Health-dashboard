"use client";
/**
 * Nutrition progress ring (rc.9): a solid track with one solid arc on top, rounded ends. No dashes, gradient or glow.
 * - `fraction` null (no target): only the neutral track, never a made-up share.
 * - 0: only the track (no dot for "nothing yet").
 * - ≥ 1: a full ring; the caller names the excess in text.
 * The arc grows from empty once after mounting and follows later changes smoothly (stroke-dashoffset transition, a
 * plain number, which WebKit animates reliably); with reduced motion it appears at once (globals.css).
 */
import { useEffect, useState, type ReactNode } from "react";

export function ProgressRing({ fraction, color, size, stroke, label, children, fluid }: {
  fraction: number | null; color: string; size: number; stroke: number; label: string; children?: ReactNode;
  /** Shrink to the available width (up to `size`), e.g. three rings side by side on a small phone. */
  fluid?: boolean;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(id); }, []);
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, mid = size / 2;
  const f = fraction === null || !Number.isFinite(fraction) ? 0 : Math.max(0, Math.min(1, fraction));
  return (
    <div className={`relative grid place-items-center ${fluid ? "w-full" : "shrink-0"}`} style={fluid ? { maxWidth: size, aspectRatio: "1" } : { width: size, height: size }} role="img" aria-label={label}>
      <svg width={fluid ? "100%" : size} height={fluid ? "100%" : size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={mid} cy={mid} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        {f > 0 && (
          <circle cx={mid} cy={mid} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" transform={`rotate(-90 ${mid} ${mid})`}
            strokeDasharray={`${c} ${c}`} strokeDashoffset={shown ? c * (1 - f) : c}
            style={{ transition: "stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)" }} data-fraction={f.toFixed(3)} />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
