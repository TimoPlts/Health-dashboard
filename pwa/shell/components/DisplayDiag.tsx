"use client";
/** The display test switches (pwa/shell/display-diag.ts). One at a time is the clearest test. */
import { useEffect, useState } from "react";
import { DIAG_VARIANTS, OFFSET_MAX, readDiag, readOffset, saveDiag, saveOffset, type DiagId } from "../display-diag";
import { Switch } from "../../../src/ui/Switch";

export function DisplayDiag() {
  const [on, setOn] = useState<DiagId[]>(readDiag());
  const set = (next: DiagId[]) => { setOn(next); saveDiag(next); };
  const [offset, setOffset] = useState(readOffset());
  const shift = (px: number) => { const v = Math.min(OFFSET_MAX, Math.max(0, px)); setOffset(v); saveOffset(v); };
  const [facts, setFacts] = useState<string[]>([]);
  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;top:0;left:0;width:1px;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    // Measured in page coordinates (viewport top + scroll offset): the display test sits far down Settings, so the
    // viewport position alone was negative (rc.4 showed "-239 px") whenever the page was scrolled.
    const header = document.querySelector("main header");
    const headerTop = header ? Math.round(header.getBoundingClientRect().top + scrollY + parseFloat(getComputedStyle(header).paddingTop)) : null;
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const top = parseFloat(cs.paddingTop) || 0;
    setFacts([
      // rc.6: the objective check of which status bar iOS applied. Opaque ("default"): the page starts below the
      // status bar, so the top safe area is 0. Translucent: the page runs under it and the safe area is > 0.
      `Status bar in use: ${!standalone ? "— (not opened from the Home Screen)" : top === 0 ? "opaque, page starts below it" : "translucent, page runs under it"}`,
      `Safe area: top ${cs.paddingTop}, bottom ${cs.paddingBottom}`,
      `Window ${innerWidth}×${innerHeight}, screen ${screen.width}×${screen.height}, pixel ratio ${devicePixelRatio}`,
      `Home Screen app: ${standalone ? "yes" : "no"}`,
      `First header line starts ${headerTop ?? "?"} px from the top (when scrolled to the top)`,
      `Status bar style requested: ${document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute("content") ?? "?"}`,
      `Extra space above the header: ${offset} px`,
    ]);
    probe.remove();
  }, [on, offset]);
  return (
    <div className="flex flex-col gap-3">
      <div className="ruler-overlay" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <span key={i} style={{ top: i * 20 }}>{i * 20}</span>)}{Array.from({ length: 17 }, (_, i) => <i key={i} style={{ top: i * 10 }} />)}</div>
      <ul className="rounded-[16px] bg-[var(--fill)] px-3.5 py-2.5 text-[13px] text-ink-2">{facts.map((f) => <li key={f}>{f}</li>)}</ul>
      <ul className="list overflow-hidden rounded-[16px] bg-[var(--fill)]">
        {DIAG_VARIANTS.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="min-w-0"><span className="block text-[15px] font-semibold">{d.label}</span><span className="block text-[12px] text-ink-3">{d.detail}</span></span>
            <Switch on={on.includes(d.id)} label={d.label} onChange={() => set(on.includes(d.id) ? on.filter((x) => x !== d.id) : [...on, d.id])} />
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3 rounded-[16px] bg-[var(--fill)] px-3.5 py-2.5">
        <span className="min-w-0"><span className="block text-[15px] font-semibold">Space above the header</span><span className="block text-[12px] text-ink-3">2 px steps. Only needed if the top text is still blurred: find the smallest value that is sharp.</span></span>
        <span className="flex shrink-0 items-center gap-2">
          <button type="button" className="pressable size-9 rounded-full bg-[var(--fill-2)] text-[18px] font-semibold" aria-label="2 px less space" disabled={offset === 0} onClick={() => shift(offset - 2)}>−</button>
          <output className="num w-12 text-center text-[15px] font-semibold" aria-live="polite">{offset} px</output>
          <button type="button" className="pressable size-9 rounded-full bg-[var(--fill-2)] text-[18px] font-semibold" aria-label="2 px more space" disabled={offset === OFFSET_MAX} onClick={() => shift(offset + 2)}>+</button>
        </span>
      </div>
      <div className="flex gap-2">
        <button type="button" className="pressable h-10 rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold" onClick={() => { set([]); shift(0); }}>All off</button>
        <button type="button" className="pressable h-10 rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold" onClick={() => location.reload()}>Reload</button>
      </div>
    </div>
  );
}
