"use client";
/** An iOS-style on/off switch (51 × 31, knob 27). The knob is anchored left: a <button> centres its content. */
import { cx } from "./kit";

export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onChange}
      className={cx("relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40", on ? "bg-[var(--ok)]" : "bg-[var(--fill-2)]")}>
      <span className={cx("absolute top-[2px] left-0 size-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.18)] transition-transform duration-200", on ? "translate-x-[22px]" : "translate-x-[2px]")} />
    </button>
  );
}
