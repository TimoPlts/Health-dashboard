"use client";

import { useState, useTransition } from "react";
import { entryNutrients, type Basis, type Unit } from "@/lib/nutrition/diary";
import { NUTRIENT_KEYS, NUTRIENT_LABEL, type NutrientKey, type Nutrients } from "@/lib/nutrition/nutrients";
import { MICRO_LABEL, MICRO_UNIT, REFERENCE_SOURCE } from "@/lib/nutrition/reference";
import type { Meal } from "@/lib/nutrition/settings";
import { Icon } from "../icons";
import { cx } from "../kit";
import { chipCls, fieldCls, gText, kcalText, parseNum, post, primaryBtn, secondaryBtn, unitLabel } from "./shared";

export interface PickFood {
  id: string; name: string; brand: string | null; kind: "product" | "custom" | "recipe" | "meal" | "generic"; basis: Basis; nutrients: Nutrients;
  servings: { label: string; amount: number }[]; favourite: boolean; complete: boolean; energyFromKj?: boolean; verified?: boolean; corrected?: string[];
  /** Generic foods: other-language names, values below quantification, micronutrients (reference-foods@1). */
  reference?: { names: { nl: string; en: string; fr: string }; below: Partial<Record<NutrientKey, string>>; micro: Partial<Record<keyof typeof MICRO_LABEL, number>>; code: number };
}
type Amount = { quantity: number; unit: Unit; servingLabel: string | null };

/** Choose how much: grams / millilitres or a serving, a few quick amounts, the meal, and log. Values preview live. */
/** Where a chosen food goes: the diary (default) or somewhere else, e.g. a daily routine being edited. */
export type Submit = (foodId: string, amount: Amount, meal: string) => Promise<{ ok: true; ids: string[] } | { ok: false; error: string }>;

export function AmountPicker({ food, date, today, meal, meals, initial, usual, grams, onLogged, onBack, onEdit, onCopied, submit, submitLabel }: {
  food: PickFood; date: string; today: string; meal: string; meals: Meal[]; initial?: Amount | null; usual?: Amount | null; grams?: number | null;
  onLogged: (ids: string[]) => void; onBack: () => void; onEdit?: () => void; onCopied?: (id: string) => void; submit?: Submit; submitLabel?: string;
}) {
  const base: Unit = food.basis === "100ml" ? "ml" : food.basis === "100g" ? "g" : "serving";
  const startUnit: Unit = initial?.unit ?? (grams ? base : food.servings.length || food.basis === "serving" ? "serving" : base);
  const [unit, setUnit] = useState<Unit>(startUnit);
  const [servingLabel, setServingLabel] = useState<string | null>(initial?.servingLabel ?? food.servings[0]?.label ?? null);
  const [qty, setQty] = useState(String(initial?.quantity ?? grams ?? (startUnit === "serving" ? 1 : 100)));
  const [mealId, setMealId] = useState(meal);
  const [time, setTime] = useState("");
  const [fav, setFav] = useState(food.favourite);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const q = parseNum(qty);
  const valid = q !== null && !Number.isNaN(q) && q > 0 && q <= 20000;
  const serving = food.servings.find((s) => s.label === servingLabel) ?? food.servings[0] ?? null;
  const preview = valid ? entryNutrients({ basis: food.basis, per: food.nutrients, quantity: q!, unit, servingAmount: unit === "serving" && food.basis !== "serving" ? serving?.amount ?? null : null }) : null;
  const quick = unit === "serving" ? [0.5, 1, 1.5, 2] : base === "ml" ? [100, 200, 250, 330, 500] : [25, 50, 100, 150, 200];

  const log = () => start(async () => {
    setErr(null);
    if (submit) {
      const s = await submit(food.id, { quantity: q!, unit, servingLabel: unit === "serving" ? servingLabel : null }, mealId);
      if (s.ok) onLogged(s.ids); else setErr(s.error);
      return;
    }
    const r = await post<{ id?: string; ids?: string[] }>("/api/food/diary", { action: "log", date, meal: mealId, foodId: food.id, amount: { quantity: q, unit, servingLabel: unit === "serving" ? servingLabel : null }, time: time || undefined });
    if (!r.ok) { setErr(r.error); return; }
    onLogged(r.data.ids ?? (r.data.id ? [r.data.id] : []));
  });
  const copy = () => start(async () => {
    const r = await post<{ id: string }>("/api/food/foods", { action: "copyGeneric", id: food.id });
    if (r.ok) onCopied?.(r.data.id); else setErr(r.error);
  });
  const use = (a: Amount) => { setUnit(a.unit); setServingLabel(a.servingLabel ?? servingLabel); setQty(String(a.quantity)); };
  const same = (a: Amount | null | undefined, b: Amount | null | undefined) => !!a && !!b && a.quantity === b.quantity && a.unit === b.unit && (a.servingLabel ?? null) === (b.servingLabel ?? null);
  const toggleFav = async () => { const r = await post("/api/food/foods", { action: "favourite", id: food.id, favourite: !fav }); if (r.ok) setFav(!fav); };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[18px] font-bold leading-tight">{food.name}</div>
          <div className="mt-0.5 text-[13px] text-ink-3">
            {[food.brand, food.kind === "recipe" ? "Recipe" : food.kind === "meal" ? "Saved meal" : food.kind === "generic" ? "Generic food" : null, food.basis === "serving" ? `${kcalText(food.nutrients.kcal)} kcal per serving` : `${kcalText(food.nutrients.kcal)} kcal per 100 ${base}`].filter(Boolean).join(" · ")}
          </div>
          {!food.complete && <div className="mt-1 text-[12px] font-semibold text-warn">Some values are missing for this food.</div>}
        </div>
        <button type="button" onClick={toggleFav} aria-pressed={fav} aria-label={fav ? "Remove from favourites" : "Add to favourites"} className="pressable grid size-10 shrink-0 place-items-center rounded-full bg-[var(--fill-2)]">
          <Icon name="star" size={18} strokeWidth={2} fill={fav ? "currentColor" : "none"} />
        </button>
      </div>

      {food.kind !== "meal" && (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Unit">
            {food.basis !== "serving" && <button type="button" className={chipCls(unit === base)} aria-pressed={unit === base} onClick={() => { setUnit(base); setQty(unit === "serving" && serving ? String(Math.round((q ?? 1) * serving.amount)) : qty); }}>{base}</button>}
            {(food.basis === "serving" ? [{ label: "serving", amount: 0 }] : food.servings).map((s) => (
              <button key={s.label} type="button" className={chipCls(unit === "serving" && (food.basis === "serving" || servingLabel === s.label))} aria-pressed={unit === "serving" && servingLabel === s.label}
                onClick={() => { setUnit("serving"); setServingLabel(food.basis === "serving" ? null : s.label); if (unit !== "serving") setQty("1"); }}>{s.label}</button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input inputMode="decimal" enterKeyHint="done" aria-label={unit === "serving" ? "Number of servings" : `Amount in ${base}`} value={qty} onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setQty(e.target.value)} onKeyDown={(e) => e.key === "Enter" && valid && log()}
              className={cx(fieldCls, "h-14 flex-1 text-center text-[28px] font-bold", !valid && qty !== "" && "shadow-[0_0_0_2px_var(--danger)]")} />
            <span className="w-20 text-[15px] font-semibold text-ink-3">{unit === "serving" ? (food.basis === "serving" ? "servings" : `× ${serving?.amount ?? ""} ${base}`) : base}</span>
          </div>
          {(initial || usual) && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Your amounts">
              {usual && <button type="button" className={chipCls(false)} onClick={() => use(usual)}>Usual {unitLabel(usual.unit, usual.quantity, usual.servingLabel)}</button>}
              {initial && !same(initial, usual) && <button type="button" className={chipCls(false)} onClick={() => use(initial)}>Last {unitLabel(initial.unit, initial.quantity, initial.servingLabel)}</button>}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5" aria-label="Quick amounts">
            {quick.map((v) => <button key={v} type="button" className={chipCls(q === v)} onClick={() => setQty(String(v))}>{v}{unit === "serving" ? "×" : ` ${base}`}</button>)}
          </div>
        </>
      )}

      <div className="grid grid-cols-4 gap-2 rounded-[18px] bg-[var(--fill)] p-3 text-center" aria-label="Nutrition for this amount">
        {([["kcal", "kcal"], ["protein", "Protein"], ["carbs", "Carbs"], ["fat", "Fat"]] as const).map(([k, l]) => (
          <div key={k}>
            <div className="num text-[19px] font-bold">{preview ? (k === "kcal" ? kcalText(preview[k]) : gText(preview[k])) : "—"}</div>
            <div className="text-[11px] font-semibold text-ink-3">{l}{k !== "kcal" && preview?.[k] != null ? " g" : ""}</div>
          </div>
        ))}
      </div>

      {food.reference && <GenericDetails food={food} onCopy={copy} pending={pending} />}

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Meal">
        {meals.map((m) => <button key={m.id} type="button" className={chipCls(mealId === m.id)} aria-pressed={mealId === m.id} onClick={() => setMealId(m.id)}>{m.name}</button>)}
      </div>
      {!submit && <label className="flex items-center gap-3 text-[14px] text-ink-2">
        <Icon name="clock" size={18} /> Time (optional)
        <input type="time" aria-label="Time eaten (optional)" value={time} onChange={(e) => setTime(e.target.value)} className="num h-10 rounded-[10px] bg-[var(--fill-2)] px-2 text-[15px]" />
      </label>}

      {err && <p role="alert" className="text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{err}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onBack} className={secondaryBtn}>Back</button>
        {onEdit && <button type="button" onClick={onEdit} className={secondaryBtn} aria-label="Edit food values"><Icon name="edit" size={16} /></button>}
        <button type="button" disabled={(!valid && food.kind !== "meal") || pending} onClick={log} className={cx(primaryBtn, "flex-1")}>{pending ? "Adding…" : submitLabel ?? (date > today ? "Add as planned" : "Add to diary")}</button>
      </div>
    </div>
  );
}

/** Generic food detail: all values per 100 g with the source's markers, micronutrients, attribution, personal copy. */
function GenericDetails({ food, onCopy, pending }: { food: PickFood; onCopy: () => void; pending: boolean }) {
  const ref = food.reference!;
  const val = (k: NutrientKey) => {
    const v = food.nutrients[k];
    if (v === null) return "not analysed";
    if (ref.below[k]) return ref.below[k]!.replace(/^< /, "< ") + (k === "kcal" ? "" : " g");
    return k === "kcal" ? `${kcalText(v)} kcal` : `${gText(v, k === "salt" ? 2 : 1)} g`;
  };
  const micro = Object.entries(ref.micro) as [keyof typeof MICRO_LABEL, number][];
  return (
    <details className="group rounded-[18px] bg-[var(--fill)] px-3 py-2">
      <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-1 text-[13px] font-semibold text-ink-2 [&::-webkit-details-marker]:hidden">
        Per 100 g, source and more nutrients<Icon name="chevronRight" size={13} strokeWidth={2.4} className="transition-transform group-open:rotate-90" />
      </summary>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 pb-2 text-[13px]">
        {NUTRIENT_KEYS.map((k) => <div key={k} className="contents"><dt className="text-ink-2">{NUTRIENT_LABEL[k]}</dt><dd className={cx("num text-right font-semibold", food.nutrients[k] === null && "text-ink-3")}>{val(k)}</dd></div>)}
        {micro.map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-3">{MICRO_LABEL[k]}</dt><dd className="num text-right text-ink-2">{gText(v, v < 10 ? 1 : 0)} {MICRO_UNIT[k]}</dd></div>)}
      </dl>
      <p className="pb-2 text-[12px] text-ink-3">Also known as: {ref.names.en} · {ref.names.fr}</p>
      <p className="pb-2 text-[11px] leading-snug text-ink-3">
        Values from the ANSES-CIQUAL food composition table {REFERENCE_SOURCE.version} (food {ref.code}), {REFERENCE_SOURCE.licence}, unchanged.
        “not analysed” stays unknown; “traces” and “&lt; …” count as 0.
      </p>
      <button type="button" disabled={pending} onClick={onCopy} className={cx(secondaryBtn, "mb-1 w-full")}><Icon name="copy" size={16} />Make my own copy to edit</button>
    </details>
  );
}
