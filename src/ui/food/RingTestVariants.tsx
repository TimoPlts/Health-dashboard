"use client";
/**
 * TEMPORARY (rc.10 ring test, /nutrition/ring-test): other ways of drawing the same progress, side by side with the
 * production ring, so the physical iPhone shows which rendering method is reliable. Remove with the ring test.
 */
import { useEffect, useState } from "react";

const box = (size: number) => ({ width: size, height: size });

/** rc.9's method exactly: dash pattern, empty until a script runs after load, then a 700 ms transition. */
export function DashAnimatedRing({ fraction, color, size, stroke }: { fraction: number; color: string; size: number; stroke: number }) {
  const [shown, setShown] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(id); }, []);
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, m = size / 2, f = Math.max(0, Math.min(1, fraction));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={m} cy={m} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
      {f > 0 && <circle cx={m} cy={m} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" transform={`rotate(-90 ${m} ${m})`}
        strokeDasharray={`${c} ${c}`} strokeDashoffset={shown ? c * (1 - f) : c} style={{ transition: "stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)" }} />}
    </svg>
  );
}

/** Dash pattern without any script or transition: the final value is in the first render. */
export function DashStaticRing({ fraction, color, size, stroke }: { fraction: number; color: string; size: number; stroke: number }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, m = size / 2, f = Math.max(0, Math.min(1, fraction));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={m} cy={m} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
      {f > 0 && <circle cx={m} cy={m} r={r} fill="none" stroke={color} strokeWidth={stroke} transform={`rotate(-90 ${m} ${m})`} strokeDasharray={`${c * f} ${c}`} />}
    </svg>
  );
}

/** CSS conic gradient cut into a ring with a radial mask: no SVG at all. */
export function ConicRing({ fraction, color, size, stroke }: { fraction: number; color: string; size: number; stroke: number }) {
  const p = Math.max(0, Math.min(1, fraction)) * 100;
  const mask = `radial-gradient(farthest-side, transparent calc(100% - ${stroke}px), #000 calc(100% - ${stroke}px + 0.5px))`;
  return <div aria-hidden="true" style={{ ...box(size), borderRadius: "50%", background: `conic-gradient(${color} 0 ${p}%, var(--track) ${p}% 100%)`, WebkitMask: mask, mask }} />;
}
