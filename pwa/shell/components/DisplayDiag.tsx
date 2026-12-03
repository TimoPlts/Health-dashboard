"use client";
/** The display test switches (pwa/shell/display-diag.ts). One at a time is the clearest test. */
import { useEffect, useState } from "react";
import { DIAG_VARIANTS, readDiag, saveDiag, type DiagId } from "../display-diag";
import { Switch } from "../../../src/ui/Switch";

export function DisplayDiag() {
  const [on, setOn] = useState<DiagId[]>(readDiag());
  const set = (next: DiagId[]) => { setOn(next); saveDiag(next); };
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
    setFacts([
      `Safe area: top ${cs.paddingTop}, bottom ${cs.paddingBottom}`,
      `Window ${innerWidth}×${innerHeight}, screen ${screen.width}×${screen.height}, pixel ratio ${devicePixelRatio}`,
      `Home Screen app: ${matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone ? "yes" : "no"}`,
      `First header line starts ${headerTop ?? "?"} px from the top (when scrolled to the top)`,
      `Status bar style: ${document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute("content") ?? "?"}`,
    ]);
    probe.remove();
  }, [on]);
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
      <div className="flex gap-2">
        <button type="button" className="pressable h-10 rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold" onClick={() => set([])}>All off</button>
        <button type="button" className="pressable h-10 rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold" onClick={() => location.reload()}>Reload</button>
      </div>
    </div>
  );
}
