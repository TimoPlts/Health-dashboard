import type { Nutrients } from "@/lib/nutrition/nutrients";
import type { Targets } from "@/lib/nutrition/diary";
import { cx } from "../kit";
import { ProgressRing } from "./ProgressRing";
import { gText, kcalText } from "./shared";

type Totals = { values: Nutrients; missing: Record<keyof Nutrients, number>; count: number };

/**
 * Calories and macros (rc.8): one calorie ring (calories left, with eaten and the target underneath) beside three
 * macro rings (eaten in the centre; target and grams left or over underneath), the same on Today (`compact`) and
 * Nutrition, only the sizes differ. Without a target a ring stays an empty dashed track and shows what you ate, never
 * a made-up share. Over a target the ring is full and the excess is named in text (warning colour for calories).
 * Missing values are "—"; partial totals are marked "≥". Rings (rc.9, ProgressRing): solid track and solid arc only,
 * never dashed or dotted; no target = the neutral track with "No target". Colours: macros keep their identity colours used in every
 * chart; calories use the neutral ink so they never read as a fourth macro.
 */
export function DaySummary({ eaten, planned, targets, remainingKcal, expenditure, compact }: {
  eaten: Totals; planned?: Totals; targets: Targets; remainingKcal: number | null; expenditure?: { kcal: number; partial: boolean } | null; compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <CalorieRing kcal={eaten.values.kcal} target={targets.kcal} remaining={remainingKcal} partial={eaten.missing.kcal > 0} size={compact ? 104 : 124} />
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
          <MacroRing label="Protein" color="var(--protein)" value={eaten.values.protein} target={targets.protein} missing={eaten.missing.protein} size={compact ? 52 : 60} />
          <MacroRing label="Carbs" color="var(--carbs)" value={eaten.values.carbs} target={targets.carbs} missing={eaten.missing.carbs} size={compact ? 52 : 60} />
          <MacroRing label="Fat" color="var(--fat)" value={eaten.values.fat} target={targets.fat} missing={eaten.missing.fat} size={compact ? 52 : 60} />
        </div>
      </div>
      {!compact && expenditure && <p className="text-[12px] text-ink-3">Fitbit energy estimate{expenditure.partial ? " so far" : ""}: <span className="num font-semibold text-ink-2">{kcalText(expenditure.kcal)} kcal</span> (wearable estimate, not measured)</p>}
      {!compact && planned && planned.count > 0 && <p className="text-[12px] text-ink-3"><span className="font-semibold text-warn">Planned earlier, not counted:</span> <span className="num font-semibold text-ink-2">{kcalText(planned.values.kcal)} kcal</span>. Open an entry to count or delete it.</p>}
      {eaten.missing.kcal > 0 && <p className="text-[12px] font-semibold text-warn">{eaten.missing.kcal} {eaten.missing.kcal === 1 ? "entry has" : "entries have"} no calories: the total is incomplete.</p>}
    </div>
  );
}

function CalorieRing({ kcal, target, remaining, partial, size }: { kcal: number | null; target: number | null; remaining: number | null; partial: boolean; size: number }) {
  const over = target !== null && remaining !== null && remaining < 0;
  const hasTarget = target !== null && target > 0;
  // Nothing logged yet with a target: the whole target is left (remaining = target), the ring is empty.
  const head = hasTarget ? (remaining === null ? null : Math.abs(remaining)) : kcal;
  const caption = !hasTarget ? "kcal eaten" : over ? "kcal over" : "kcal left";
  const eatenText = kcal === null ? "—" : `${partial ? "≥" : ""}${kcalText(kcal)}`;
  const label = hasTarget
    ? `Calories: ${eatenText} of ${kcalText(target)} kcal eaten, ${kcal === null ? "nothing logged" : over ? `${kcalText(-remaining!)} over target` : `${kcalText(remaining!)} left`}`
    : `Calories: ${eatenText} kcal eaten, no target set`;
  return (
    <div className="flex shrink-0 flex-col items-center gap-1" style={{ width: size }}>
      <ProgressRing fraction={hasTarget ? (kcal ?? 0) / target! : null} color={over ? "var(--warn)" : "var(--ink)"} size={size} stroke={size > 110 ? 10 : 9} label={label}>
        <div aria-hidden="true" className="leading-none">
          <div className={cx("num font-semibold tracking-tight", size > 110 ? "text-[28px]" : "text-[24px]", head === null && "text-ink-4", over && "text-warn")}>{head === null ? "—" : kcalText(head)}</div>
          <div className="mt-1 text-[11px] font-medium text-ink-3">{caption}</div>
        </div>
      </ProgressRing>
      <div aria-hidden="true" className="num text-center text-[11.5px] leading-tight text-ink-3">
        {kcal === null ? (hasTarget ? `Nothing logged · target ${kcalText(target)}` : "Nothing logged") : <><span className="font-semibold text-ink-2">{eatenText}</span>{hasTarget ? ` of ${kcalText(target)} eaten` : " eaten"}</>}
        {!hasTarget && <span className="block font-medium text-ink-2">No target</span>}
      </div>
    </div>
  );
}

function MacroRing({ label, color, value, target, missing, size }: { label: string; color: string; value: number | null; target: number | null; missing: number; size: number }) {
  const hasTarget = target !== null && target > 0;
  const left = hasTarget && value !== null ? target! - value : null;
  const v = value === null ? "—" : `${missing > 0 ? "≥" : ""}${gText(value)}`;
  const a11y = `${label}: ${v === "—" ? "nothing logged" : `${v} g`}${hasTarget ? ` of ${target} g` : ", no target"}${left === null ? "" : left < 0 ? `, ${gText(-left)} g over` : `, ${gText(left)} g left`}${missing > 0 && value !== null ? ` (at least; ${missing} food${missing === 1 ? "" : "s"} without a value)` : ""}`;
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <ProgressRing fraction={hasTarget ? (value ?? 0) / target! : null} color={color} size={size} stroke={size > 56 ? 6.5 : 6} label={a11y} fluid>
        <span aria-hidden="true" className={cx("num text-[13px] leading-none font-semibold", value === null && "text-ink-4")}>{v}</span>
      </ProgressRing>
      <div aria-hidden="true" className="w-full min-w-0 text-center leading-tight">
        <div className="truncate text-[12px] font-medium text-ink-2">{label}</div>
        <div className="num truncate text-[11px] text-ink-3">{hasTarget ? `of ${target} g` : "No target"}</div>
        {left !== null && <div className={cx("num truncate text-[11px] font-semibold", left < 0 ? "text-warn" : "text-ink-2")}>{left < 0 ? `${gText(-left)} g over` : `${gText(left)} g left`}</div>}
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
