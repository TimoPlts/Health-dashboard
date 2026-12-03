import type { Nutrients } from "@/lib/nutrition/nutrients";
import type { Targets } from "@/lib/nutrition/diary";
import { cx } from "../kit";
import { gText, kcalText } from "./shared";

type Totals = { values: Nutrients; missing: Record<keyof Nutrients, number>; count: number };

/**
 * Calories and macros (rc.5, Concept D): "Calories left" as the headline with one calorie bar, then a compact bar per
 * macro against its own target, so each is readable at a glance. Without a calorie target the number of calories eaten
 * stands on its own (no bar to "complete"). Missing values are "—"; partial totals are marked "≥".
 */
export function DaySummary({ eaten, planned, targets, remainingKcal, expenditure, compact }: {
  eaten: Totals; planned?: Totals; targets: Targets; remainingKcal: number | null; expenditure?: { kcal: number; partial: boolean } | null; compact?: boolean;
}) {
  const kcal = eaten.values.kcal;
  const over = remainingKcal !== null && remainingKcal < 0;
  const head = targets.kcal && remainingKcal !== null ? Math.abs(remainingKcal) : kcal;
  const kcalPct = targets.kcal && kcal !== null ? Math.min(1, kcal / targets.kcal) : null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-ink-2">{targets.kcal ? (over ? "Over target" : "Calories left") : "Calories eaten"}</div>
          <div className={cx("num mt-0.5 leading-none font-semibold", compact ? "text-[30px]" : "text-[34px]", head === null && "text-ink-4")}>{head === null ? "—" : kcalText(head)}<span className="ml-1 text-[13px] font-medium tracking-normal text-ink-3">kcal</span></div>
        </div>
        {targets.kcal ? <div className="num text-right text-[13px] leading-snug text-ink-2">{kcal === null ? "—" : kcalText(kcal)} eaten<br /><span className="text-ink-3">of {kcalText(targets.kcal)}</span></div> : null}
      </div>
      {targets.kcal ? (
        <div className="h-2 overflow-hidden rounded-full bg-[var(--track)]" role="progressbar" aria-label="Calories toward target" aria-valuemin={0} aria-valuemax={100} aria-valuenow={kcalPct !== null ? Math.round(kcalPct * 100) : 0}>
          {kcalPct !== null && <div className="h-full rounded-full" style={{ width: `${Math.max(2, kcalPct * 100)}%`, background: over ? "var(--warn)" : "var(--food)" }} />}
        </div>
      ) : null}
      <div className="grid grid-cols-3 gap-3">
        <MacroBar label="Protein" color="var(--protein)" value={eaten.values.protein} target={targets.protein} missing={eaten.missing.protein} stacked />
        <MacroBar label="Carbs" color="var(--carbs)" value={eaten.values.carbs} target={targets.carbs} missing={eaten.missing.carbs} stacked />
        <MacroBar label="Fat" color="var(--fat)" value={eaten.values.fat} target={targets.fat} missing={eaten.missing.fat} stacked />
      </div>
      {!compact && expenditure && <p className="text-[12px] text-ink-3">Fitbit energy estimate{expenditure.partial ? " so far" : ""}: <span className="num font-semibold text-ink-2">{kcalText(expenditure.kcal)} kcal</span> (wearable estimate, not measured)</p>}
      {!compact && planned && planned.count > 0 && <p className="text-[12px] text-ink-3">Planned, not eaten yet: <span className="num font-semibold text-ink-2">{kcalText(planned.values.kcal)} kcal</span></p>}
      {eaten.missing.kcal > 0 && <p className="text-[12px] font-semibold text-warn">{eaten.missing.kcal} {eaten.missing.kcal === 1 ? "entry has" : "entries have"} no calories: the total is incomplete.</p>}
    </div>
  );
}

export function MacroBar({ label, color, value, target, missing, stacked }: { label: string; color: string; value: number | null; target: number | null; missing: number; stacked?: boolean }) {
  const pct = target && value !== null ? Math.min(1, value / target) : null;
  if (stacked) {
    return (
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-2"><span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />{label}</div>
        <div className="num mt-0.5 truncate text-[16px] font-semibold" title={missing > 0 ? "At least this much: some foods have no value for it" : undefined}>
          {value === null ? "—" : `${missing > 0 ? "≥" : ""}${gText(value)}`}<span className="text-[12px] font-medium text-ink-3">{target ? ` / ${target} g` : value === null ? "" : " g"}</span>
          {missing > 0 && value !== null && <span className="sr-only"> (at least; {missing} food{missing === 1 ? "" : "s"} without a value)</span>}
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--track)]" role={target ? "progressbar" : undefined} aria-label={target ? `${label} toward target` : undefined}
          aria-valuemin={target ? 0 : undefined} aria-valuemax={target ? 100 : undefined} aria-valuenow={pct !== null ? Math.round(pct * 100) : undefined}>
          {target && value !== null && <div className="h-full rounded-full" style={{ width: `${Math.max(2, (pct ?? 0) * 100)}%`, background: color }} />}
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-baseline justify-between text-[12px]">
        <span className="flex shrink-0 items-center gap-1.5 font-semibold"><span className="size-2 rounded-full" style={{ background: color }} aria-hidden="true" />{label}</span>
        <span className="num ml-2 truncate text-right text-ink-2" title={missing > 0 ? "At least this much: some foods have no value for it" : undefined}>
          {value === null ? "—" : `${missing > 0 ? "≥ " : ""}${gText(value)} g`}{target ? <span className="text-ink-3"> / {target} g</span> : null}
          {missing > 0 && value !== null && <span className="sr-only"> (at least; {missing} food{missing === 1 ? "" : "s"} without a value)</span>}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--track)]" role={target ? "progressbar" : undefined} aria-label={target ? `${label} toward target` : undefined}
        aria-valuemin={target ? 0 : undefined} aria-valuemax={target ? 100 : undefined} aria-valuenow={pct !== null ? Math.round(pct * 100) : undefined}>
        {target && value !== null && <div className="h-full rounded-full" style={{ width: `${Math.max(2, (pct ?? 0) * 100)}%`, background: color }} />}
      </div>
    </div>
  );
}

/** Secondary nutrients: shown only when at least one entry gives them; partial coverage is marked. */
export function MicroRow({ totals }: { totals: Totals }) {
  const items = ([["fibre", "Fibre"], ["sugars", "Sugars"], ["satFat", "Sat. fat"], ["salt", "Salt"]] as const).filter(([k]) => totals.values[k] !== null);
  if (!items.length) return null;
  return (
    <div className="grid grid-cols-4 gap-2 border-t border-hairline pt-3 text-center">
      {items.map(([k, l]) => (
        <div key={k}>
          <div className="num text-[15px] font-semibold">{gText(totals.values[k], k === "salt" ? 2 : 1)} g</div>
          <div className="text-[11px] text-ink-3">{l}{totals.missing[k] > 0 ? ` · ${totals.count - totals.missing[k]}/${totals.count} items` : ""}</div>
        </div>
      ))}
    </div>
  );
}
