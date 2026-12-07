"use client";

import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { cx } from "./kit";

const shift = (date: string, d: number) => new Date(Date.parse(`${date}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
const dayLabel = (date: string, today: string) => {
  if (date === today) return "Today";
  if (date === shift(today, -1)) return "Yesterday";
  if (date === shift(today, 1)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(Date.parse(`${date}T12:00:00Z`));
};

/** Previous / next day capsule. Uses ?date= so every day is a shareable, back-button-friendly URL. */
export function DateNav({ date, today, earliest, latest }: { date: string; today: string; earliest?: string | null; latest?: string }) {
  const path = usePathname();
  const params = useSearchParams();
  const href = (d: string) => { const p = new URLSearchParams(params); if (d === today) p.delete("date"); else p.set("date", d); const q = p.toString(); return q ? `${path}?${q}` : path; };
  const canBack = !earliest || date > earliest, canFwd = date < (latest ?? today);
  const btn = "pressable hit grid size-9 place-items-center rounded-full text-ink-2 disabled:opacity-30";
  return (
    <div className="glass glass-pill flex items-center gap-0.5 p-1">
      {canBack ? <Link aria-label="Previous day" className={btn} href={href(shift(date, -1))} transitionTypes={["nav-back"]} scroll={false}><Icon name="chevronLeft" size={18} strokeWidth={2.4} /></Link>
        : <button aria-label="Previous day" className={btn} disabled><Icon name="chevronLeft" size={18} strokeWidth={2.4} /></button>}
      <Link href={href(today)} scroll={false} className="min-w-[84px] px-1 text-center text-[14px] font-semibold">{dayLabel(date, today)}</Link>
      {canFwd ? <Link aria-label="Next day" className={btn} href={href(shift(date, 1))} transitionTypes={["nav-forward"]} scroll={false}><Icon name="chevronRight" size={18} strokeWidth={2.4} /></Link>
        : <button aria-label="Next day" className={btn} disabled><Icon name="chevronRight" size={18} strokeWidth={2.4} /></button>}
    </div>
  );
}

/** iOS segmented control bound to a search param. */
export function Segmented({ param, options, value }: { param: string; options: { value: string; label: string }[]; value: string }) {
  const path = usePathname();
  const params = useSearchParams();
  const reduce = useReducedMotion();
  const list = useRef<HTMLDivElement>(null);
  // A scrolling control keeps the selected option in view (e.g. "Food" on a small phone).
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>("[aria-selected=true]");
    if (el && list.current && list.current.scrollWidth > list.current.clientWidth) list.current.scrollLeft = el.offsetLeft - 12;
  }, [value]);
  return (
    <div ref={list} role="tablist" className={cx("relative flex rounded-[12px] bg-[var(--fill-2)] p-[3px]", options.length > 5 && "overflow-x-auto [scrollbar-width:none]")}>
      {options.map((o) => {
        const on = o.value === value;
        const p = new URLSearchParams(params); p.set(param, o.value);
        return (
          <Link key={o.value} role="tab" aria-selected={on} href={`${path}?${p}`} scroll={false} replace
            className={cx("relative rounded-[9px] py-1.5 text-center text-[13px] font-semibold whitespace-nowrap transition-colors", options.length > 5 ? "flex-none px-3.5" : "flex-1", on ? "text-ink" : "text-ink-2")}>
            {on && <motion.span layoutId={`seg-${param}`} className="absolute inset-0 rounded-[9px] bg-[var(--bg-elev)] shadow-[0_1px_3px_rgba(0,0,0,0.12)]" transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }} />}
            <span className="relative">{o.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Native-feeling bottom sheet: scrim, spring-in, drag-down to dismiss, Escape to close, focus moved into the sheet.
 * rc.11: the sheet is a fixed header (handle + title, where drag-to-dismiss starts) above a body that scrolls
 * natively. Before, the whole panel was draggable, and Motion sets `touch-action: pan-x` on a vertical drag target,
 * which switched off vertical touch scrolling: on the iPhone a long sheet could not be scrolled to its Save button.
 * The sheet also fits the visible area above the keyboard (visualViewport) and keeps the focused field in view.
 * Forms put their main button in <SheetFooter>, which stays at the bottom of the visible sheet.
 */
export function Sheet({ trigger, title, children, triggerClassName, dragToDismiss = true, triggerLabel, defaultOpen = false }: { trigger: ReactNode; title: string; children: ReactNode | ((close: () => void) => ReactNode); triggerClassName?: string; dragToDismiss?: boolean; triggerLabel?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // Keyboard and VoiceOver users land back on the button that opened the sheet.
  useEffect(() => { if (wasOpen.current && !open) triggerRef.current?.focus(); wasOpen.current = open; }, [open]);
  useEffect(() => setMounted(true), []);
  const reduce = useReducedMotion();
  const drag = useDragControls();
  const vv = useVisibleViewport(open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open]);
  // A field focused inside the sheet stays visible once the keyboard has opened (the sheet shrinks above it).
  const keepFocusedInView = (e: React.FocusEvent) => {
    const el = e.target as HTMLElement;
    if (!el.matches("input, textarea, select")) return;
    setTimeout(() => el.scrollIntoView({ block: "nearest", behavior: "smooth" }), 320);
  };
  return (
    <>
      <button ref={triggerRef} type="button" className={cx("pressable", triggerClassName)} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={triggerLabel}>{trigger}</button>
      {/* Portalled to <body>: a sheet opened from inside a glass card would otherwise be positioned and clipped by
          that card (backdrop-filter makes it the containing block for fixed elements). */}
      {mounted && createPortal(<AnimatePresence>
        {open && (
          <div className="fixed inset-x-0 top-0 z-[70] flex items-end justify-center" style={{ top: vv.top, height: vv.height }}>
            <motion.div className="absolute inset-0 bg-[var(--scrim)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.div role="dialog" aria-modal="true" aria-label={title}
              className="liquid liquid-thick relative flex w-full max-w-[560px] flex-col overflow-hidden rounded-t-[var(--radius-xl)]"
              style={{ borderTopLeftRadius: 30, borderTopRightRadius: 30, maxHeight: vv.keyboard ? "calc(100% - 8px)" : "min(86dvh, calc(100% - 8px))" }}
              initial={reduce ? { opacity: 0 } : { y: "100%" }} animate={reduce ? { opacity: 1 } : { y: 0 }} exit={reduce ? { opacity: 0 } : { y: "100%" }}
              transition={{ type: "spring", stiffness: 420, damping: 40 }}
              // Dragging starts only from the header (dragListener off), so the body keeps native touch scrolling.
              drag={reduce || !dragToDismiss ? false : "y"} dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) setOpen(false); }}
              ref={(el) => el?.focus()} tabIndex={-1}>
              <div className="shrink-0 px-5 pt-2.5" style={dragToDismiss && !reduce ? { touchAction: "none" } : undefined}
                onPointerDown={(e) => { if (dragToDismiss && !reduce && !(e.target as HTMLElement).closest("button")) drag.start(e); }}>
                <div className="mx-auto mb-3 h-[5px] w-10 rounded-full bg-[var(--fill-2)]" aria-hidden="true" />
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="text-[20px] font-bold tracking-[-0.02em]">{title}</h2>
                  <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="pressable hit grid size-8 place-items-center rounded-full bg-[var(--fill-2)] text-ink-2"><Icon name="close" size={16} strokeWidth={2.4} /></button>
                </div>
              </div>
              <div data-sheet-body className="sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5" onFocus={keepFocusedInView}>
                {typeof children === "function" ? children(() => setOpen(false)) : children}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>, document.body)}
    </>
  );
}

/** The main button(s) of a form in a sheet: stays at the bottom of the visible sheet, above the safe area and keyboard. */
export function SheetFooter({ children }: { children: ReactNode }) {
  return <div className="sheet-footer">{children}</div>;
}

/**
 * The part of the screen not covered by the keyboard. iOS keeps the layout viewport when the keyboard opens, so a
 * fixed sheet would sit partly behind it; the sheet uses this area instead (top offset and height).
 */
function useVisibleViewport(active: boolean) {
  const [v, setV] = useState<{ top: number | string; height: number | string; keyboard: boolean }>({ top: 0, height: "100%", keyboard: false });
  useEffect(() => {
    const vp = typeof window !== "undefined" ? window.visualViewport : null;
    if (!active || !vp) return;
    const update = () => {
      const keyboard = window.innerHeight - vp.height > 120;
      setV(keyboard ? { top: vp.offsetTop, height: vp.height, keyboard } : { top: 0, height: "100%", keyboard });
    };
    update();
    vp.addEventListener("resize", update); vp.addEventListener("scroll", update);
    return () => { vp.removeEventListener("resize", update); vp.removeEventListener("scroll", update); };
  }, [active]);
  return v;
}

/** Exclude / include a workout in analytics (provider data untouched). */
export function ExcludeToggle({ sessionIds, excluded }: { sessionIds: string[]; excluded: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending}
      className={cx("pressable inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[14px] font-semibold", excluded ? "bg-tint text-on-tint" : "bg-[var(--fill-2)] text-ink")}
      onClick={() => start(async () => {
        await fetch("/api/workouts/exclude", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionIds, excluded: !excluded }) });
        router.refresh();
      })}>
      <Icon name={excluded ? "check" : "eyeOff"} size={16} strokeWidth={2.2} />
      {pending ? "Saving…" : excluded ? "Include in analytics" : "Exclude from analytics"}
    </button>
  );
}
