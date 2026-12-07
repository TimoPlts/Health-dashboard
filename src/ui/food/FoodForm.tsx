"use client";

import { useMemo, useState, useTransition } from "react";
import { EMPTY_NUTRIENTS, KJ_PER_KCAL, NUTRIENT_KEYS, nutrientProblems, problemText, type NutrientKey, type Nutrients } from "@/lib/nutrition/nutrients";
import { parseBarcode } from "@/lib/nutrition/barcode";
import type { Basis } from "@/lib/nutrition/diary";
import { SheetFooter } from "../controls";
import { Icon } from "../icons";
import { cx } from "../kit";
import { chipCls, fieldCls, parseNum, post, primaryBtn, secondaryBtn } from "./shared";

export interface FoodFormValue {
  name: string; brand: string | null; basis: Basis; nutrients: Nutrients; servings: { label: string; amount: number }[]; note: string | null;
}
type Mode = { kind: "create"; barcode?: string | null; storeItem?: string | null } | { kind: "edit"; id: string } | { kind: "correct"; code: string };

const MAIN: NutrientKey[] = ["protein", "carbs", "fat"];
const MORE: NutrientKey[] = ["satFat", "sugars", "fibre", "salt"];
const LABEL: Record<NutrientKey, string> = { kcal: "Energy", protein: "Protein", carbs: "Carbohydrates", fat: "Fat", satFat: "of which saturated", sugars: "of which sugars", fibre: "Fibre", salt: "Salt" };

const txt = (v: number | null) => (v === null ? "" : String(Math.round(v * 100) / 100));

/**
 * Enter or correct a food from its packaging: values per 100 g or 100 ml as printed, energy in kcal or kJ, optional
 * details. An empty field stays empty (unknown), never 0. Plausibility warnings are shown, not enforced.
 */
export function FoodForm({ mode, initial, onSaved, onCancel }: { mode: Mode; initial?: Partial<FoodFormValue>; onSaved: (id: string) => void; onCancel?: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [brand, setBrand] = useState(initial?.brand ?? "");
  const [basis, setBasis] = useState<Basis>(initial?.basis === "serving" ? "100g" : initial?.basis ?? "100g");
  const [energyUnit, setEnergyUnit] = useState<"kcal" | "kJ">("kcal");
  const [vals, setVals] = useState<Record<NutrientKey, string>>(() => Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, txt(initial?.nutrients?.[k] ?? null)])) as Record<NutrientKey, string>);
  const [servings, setServings] = useState<{ label: string; amount: string }[]>(() => (initial?.servings ?? []).map((s) => ({ label: s.label, amount: String(s.amount) })));
  const [barcode, setBarcode] = useState(mode.kind === "create" ? mode.barcode ?? "" : "");
  const [weightEncoded, setWeightEncoded] = useState(false);
  const [more, setMore] = useState(MORE.some((k) => initial?.nutrients?.[k] != null));
  const [note, setNote] = useState(initial?.note ?? "");
  const [error, setError] = useState<{ text: string; conflictId?: string } | null>(null);
  const [pending, start] = useTransition();
  const unit = basis === "100ml" ? "ml" : "g";

  const nutrients = useMemo(() => {
    const n: Nutrients = { ...EMPTY_NUTRIENTS };
    for (const k of NUTRIENT_KEYS) n[k] = parseNum(vals[k]);
    if (n.kcal !== null && energyUnit === "kJ" && !Number.isNaN(n.kcal)) n.kcal = Math.round((n.kcal / KJ_PER_KCAL) * 10) / 10;
    return n;
  }, [vals, energyUnit]);
  const invalid = NUTRIENT_KEYS.some((k) => Number.isNaN(nutrients[k]));
  const problems = invalid ? [] : nutrientProblems(nutrients);
  const hardProblem = problems.some((p) => p.kind === "range");
  const servingList = servings.filter((s) => s.label.trim() || s.amount).map((s) => ({ label: s.label.trim() || `${s.amount} ${unit}`, amount: Number(s.amount.replace(",", ".")) }));
  const servingsValid = servingList.every((s) => s.amount > 0 && s.amount <= 5000);
  const storeItem = mode.kind === "create" ? mode.storeItem ?? null : null;
  const bcValid = !barcode.trim() || Boolean(parseBarcode(barcode));
  const canSave = name.trim().length > 0 && nutrients.kcal !== null && !invalid && !hardProblem && servingsValid && bcValid;

  const save = () => start(async () => {
    setError(null);
    const food = {
      name: name.trim(), brand: brand.trim() || null, basis, nutrients, servings: servingList, note: note.trim() || null, verified: true,
      barcode: storeItem ? null : barcode.trim() || null,
      storeItem: storeItem ? { item: storeItem, weightEncoded } : null,
    };
    const body = mode.kind === "edit" ? { action: "update", id: mode.id, food } : mode.kind === "correct" ? { action: "saveProduct", code: mode.code, overrides: food } : { action: "create", food };
    let r = await post<{ id: string }>("/api/food/foods", body);
    if (!r.ok && mode.kind === "create" && /already exists/.test(r.error) && r.data.conflictId) {
      setError({ text: `${r.error} Save anyway as a separate food?`, conflictId: String(r.data.conflictId) });
      return;
    }
    if (!r.ok) { setError({ text: r.error, conflictId: r.data.conflictId as string | undefined }); return; }
    onSaved(r.data.id);
    void r;
  });
  const saveDuplicate = () => start(async () => {
    const r = await post<{ id: string }>("/api/food/foods", { action: "create", allowDuplicate: true, food: { name: name.trim(), brand: brand.trim() || null, basis, nutrients, servings: servingList, note: note.trim() || null, verified: true, barcode: barcode.trim() || null, storeItem: storeItem ? { item: storeItem, weightEncoded } : null } });
    if (r.ok) onSaved(r.data.id); else setError({ text: r.error });
  });

  const field = (k: NutrientKey, label: string, suffix: string) => (
    <label key={k} className="flex items-center gap-3 py-1.5">
      <span className={cx("min-w-0 flex-1 text-[15px]", MORE.includes(k) && k !== "fibre" && k !== "salt" ? "pl-3 text-ink-2" : "font-medium")}>{label}</span>
      <span className="flex w-[8.5rem] items-center gap-1.5">
        <input inputMode="decimal" enterKeyHint="next" aria-label={`${label} per 100 ${unit}${k === "kcal" ? ` in ${energyUnit}` : " in grams"}`} value={vals[k]} placeholder="—"
          onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} className={cx(fieldCls, "text-right", Number.isNaN(parseNum(vals[k])) && "shadow-[0_0_0_2px_var(--danger)]")} />
        <span className="w-8 shrink-0 text-[13px] text-ink-3">{suffix}</span>
      </span>
    </label>
  );

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (canSave) save(); }}>
      {mode.kind === "correct" && <p className="rounded-[14px] bg-[var(--fill)] p-3 text-[13px] text-ink-2">Your corrections are saved in your library only. The Open Food Facts record is kept unchanged, and you can reset to it later.</p>}
      <div className="grid gap-2">
        <input aria-label="Food name" required maxLength={80} placeholder="Name, e.g. Skyr natural" value={name} onChange={(e) => setName(e.target.value)} className={fieldCls.replace("num ", "")} />
        <input aria-label="Brand (optional)" maxLength={60} placeholder="Brand (optional)" value={brand} onChange={(e) => setBrand(e.target.value)} className={fieldCls.replace("num ", "")} />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-ink-3">Nutrition as on the label</span>
          <span className="flex gap-1.5" role="group" aria-label="Values per">
            <button type="button" className={chipCls(basis === "100g")} aria-pressed={basis === "100g"} onClick={() => setBasis("100g")}>per 100 g</button>
            <button type="button" className={chipCls(basis === "100ml")} aria-pressed={basis === "100ml"} onClick={() => setBasis("100ml")}>per 100 ml</button>
          </span>
        </div>
        <div className="rounded-[18px] bg-[var(--fill)] px-3 py-1">
          <label className="flex items-center gap-3 py-1.5">
            <span className="min-w-0 flex-1 text-[15px] font-semibold">Energy</span>
            <span className="flex w-[8.5rem] items-center gap-1.5">
              <input inputMode="decimal" aria-label={`Energy per 100 ${unit} in ${energyUnit}`} value={vals.kcal} placeholder="—" required
                onChange={(e) => setVals((v) => ({ ...v, kcal: e.target.value }))} className={cx(fieldCls, "text-right", Number.isNaN(parseNum(vals.kcal)) && "shadow-[0_0_0_2px_var(--danger)]")} />
              <button type="button" onClick={() => setEnergyUnit((u) => (u === "kcal" ? "kJ" : "kcal"))} aria-label={`Energy unit ${energyUnit}, switch`} className="pressable w-8 shrink-0 rounded-[8px] text-[13px] font-semibold text-ink-2 underline decoration-dotted underline-offset-4">{energyUnit}</button>
            </span>
          </label>
          {energyUnit === "kJ" && nutrients.kcal !== null && !Number.isNaN(nutrients.kcal) && <p className="pb-1 text-right text-[12px] text-ink-3">= {Math.round(nutrients.kcal)} kcal (÷ 4.184)</p>}
          {MAIN.map((k) => field(k, LABEL[k], "g"))}
          {more ? MORE.map((k) => field(k, LABEL[k], "g")) : (
            <button type="button" onClick={() => setMore(true)} className="pressable py-2 text-[13px] font-semibold text-ink-2">+ Saturated fat, sugars, fibre, salt</button>
          )}
        </div>
        <p className="mt-1.5 px-1 text-[12px] text-ink-3">Leave a field empty if the label does not give it. It stays unknown, never 0.</p>
      </div>

      {problems.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-[14px] bg-[color-mix(in_oklab,var(--warn)_12%,transparent)] p-3 text-[13px]" aria-label="Check these values">
          {problems.map((p, i) => <li key={i} className="flex gap-2"><Icon name="alert" size={16} className="mt-0.5 shrink-0 text-warn" />{problemText(p)}</li>)}
        </ul>
      )}

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-ink-3">Serving sizes (optional)</span>
          {servings.length < 6 && <button type="button" onClick={() => setServings((s) => [...s, { label: "", amount: "" }])} className="pressable text-[13px] font-semibold text-ink-2">+ Add</button>}
        </div>
        {servings.length === 0 && <p className="px-1 text-[13px] text-ink-3">E.g. “1 slice” = 35 {unit}, so you can log by slice.</p>}
        {servings.map((s, i) => (
          <div key={i} className="mb-2 flex items-center gap-2">
            <input aria-label={`Serving ${i + 1} name`} placeholder="1 portion" maxLength={40} value={s.label} onChange={(e) => setServings((x) => x.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} className={cx(fieldCls.replace("num ", ""), "flex-1")} />
            <input aria-label={`Serving ${i + 1} amount in ${unit}`} inputMode="decimal" placeholder={unit} value={s.amount} onChange={(e) => setServings((x) => x.map((y, j) => (j === i ? { ...y, amount: e.target.value } : y)))} className={cx(fieldCls, "w-20 text-right")} />
            <span className="w-5 text-[13px] text-ink-3">{unit}</span>
            <button type="button" aria-label={`Remove serving ${i + 1}`} onClick={() => setServings((x) => x.filter((_, j) => j !== i))} className="pressable grid size-9 place-items-center rounded-full text-ink-3"><Icon name="close" size={16} /></button>
          </div>
        ))}
      </div>

      {storeItem ? (
        <div className="rounded-[14px] bg-[var(--fill)] p-3 text-[13px]">
          <p className="text-ink-2">In-store code, item <span className="num font-semibold text-ink">{storeItem}</span>. Future labels with this item number will open this food.</p>
          <label className="mt-2 flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={weightEncoded} onChange={(e) => setWeightEncoded(e.target.checked)} className="size-5 accent-[var(--ink)]" />
            The label encodes the weight in grams
          </label>
          <p className="mt-1 text-[12px] text-ink-3">Only tick this if the 5 digits after the item number match the weight printed on the label (some shops encode the price instead).</p>
        </div>
      ) : mode.kind !== "correct" && (
        <label className="grid gap-1.5">
          <span className="text-[13px] font-semibold text-ink-3">Barcode (optional)</span>
          <input inputMode="numeric" aria-label="Barcode" placeholder="EAN-13 / EAN-8 / UPC" value={barcode} onChange={(e) => setBarcode(e.target.value.replace(/[^\d]/g, ""))} className={cx(fieldCls, !bcValid && "shadow-[0_0_0_2px_var(--danger)]")} />
          {!bcValid && <span className="text-[12px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">Check digit does not match: check the number.</span>}
        </label>
      )}

      <input aria-label="Note (optional)" maxLength={300} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls.replace("num ", "")} />

      {error && (
        <div role="alert" className="text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">
          {error.text}
          {error.conflictId && /Save anyway/.test(error.text) && <button type="button" onClick={saveDuplicate} className="ml-2 underline">Save anyway</button>}
        </div>
      )}
      <SheetFooter><div className="flex gap-2">
        {onCancel && <button type="button" onClick={onCancel} className={secondaryBtn}>Back</button>}
        <button type="submit" disabled={!canSave || pending} className={cx(primaryBtn, "flex-1")}>{pending ? "Saving…" : mode.kind === "edit" ? "Save changes" : "Save food"}</button>
      </div></SheetFooter>
    </form>
  );
}
