import type { Nutrients } from "@/lib/nutrition/nutrients";
import type { Targets } from "@/lib/nutrition/diary";
import { Ring } from "../charts/Ring";
import { cx } from "../kit";
import { gText, kcalText } from "./shared";

type Totals = { values: Nutrients; missing: Record<keyof Nutrients, number>; count: number };

/** Calories ring + macro bars. Without a target there is no ring fill to "complete": the number stands on its own. */
export function DaySummary({ eaten, planned, targets, remainingKcal, expenditure, compact }: {
  eaten: Totals; planned?: Totals; targets: Targets; remainingKcal: number | null; expenditure?: { kcal: number; partial: boolean } | null; compact?: boolean;
}) {
  const kcal = eaten.values.kcal;
  const over = remainingKcal !== null && remainingKcal < 0;
  return (
    <div className="flex flex-col gap-2">
    <div className={cx("flex items-center gap-4", compact && "gap-3")}>
      <div className={cx("shrink-0", compact ? "w-[30%] max-w-[92px]" : "w-[34%] max-w-[118px]")}>
      <Ring fluid value={targets.kcal ? Math.min(kcal ?? 0, targets.kcal) : null} max={targets.kcal ?? 1} color="var(--food)" size={compact ? 92 : 118} stroke={compact ? 9 : 11}
        label={targets.kcal ? `${kcalText(kcal ?? 0)} of ${kcalText(targets.kcal)} kcal eaten` : `${kcalText(kcal)} kcal eaten`}>
        <div className="text-center leading-none">
          <div className={cx("num font-bold tracking-[-0.03em]", compact ? "text-[20px]" : "text-[24px] sm:text-[28px]", kcal === null && "text-ink-4")}>{kcal === null ? "—" : kcalText(kcal)}</div>
          <div className="mt-1 text-[11px] font-semibold text-ink-3">kcal eaten</div>
        </div>
      </Ring>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="whitespace-nowrap text-[13px] font-semibold text-ink-3">{targets.kcal ? (over ? "Over target" : "Remaining") : "No calorie target"}</span>
          <span className="num whitespace-nowrap text-[17px] font-bold">{targets.kcal && remainingKcal !== null ? `${kcalText(Math.abs(remainingKcal))} kcal` : ""}</span>
        </div>
        <MacroBar label="Protein" color="var(--protein)" value={eaten.values.protein} target={targets.protein} missing={eaten.missing.protein} />
        <MacroBar label="Carbs" color="var(--carbs)" value={eaten.values.carbs} target={targets.carbs} missing={eaten.missing.carbs} />
        <MacroBar label="Fat" color="var(--fat)" value={eaten.values.fat} target={targets.fat} missing={eaten.missing.fat} />
      </div>
    </div>
    {!compact && expenditure && <p className="text-[12px] text-ink-3">Fitbit energy estimate{expenditure.partial ? " so far" : ""}: <span className="num font-semibold text-ink-2">{kcalText(expenditure.kcal)} kcal</span> (wearable estimate, not measured)</p>}
    {!compact && planned && planned.count > 0 && <p className="text-[12px] text-ink-3">Planned, not eaten yet: <span className="num font-semibold text-ink-2">{kcalText(planned.values.kcal)} kcal</span></p>}
    {eaten.missing.kcal > 0 && <p className="text-[12px] font-semibold text-warn">{eaten.missing.kcal} {eaten.missing.kcal === 1 ? "entry has" : "entries have"} no calories: the total is incomplete.</p>}
    </div>
  );
}

export function MacroBar({ label, color, value, target, missing }: { label: string; color: string; value: number | null; target: number | null; missing: number }) {
  const pct = target && value !== null ? Math.min(1, value / target) : null;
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
