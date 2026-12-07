"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { NutritionSettings } from "@/lib/nutrition/settings";
import { Icon } from "../icons";
import { Sheet, SheetFooter } from "../controls";
import { cx } from "../kit";
import { chipCls, fieldCls, parseNum, post, primaryBtn } from "./shared";

const FIELDS = [["kcal", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbohydrates", "g"], ["fat", "Fat", "g"], ["fibre", "Fibre", "g"]] as const;

/**
 * Your nutrition targets, meal names, water and food-search preferences. Every target is optional; Baseline does not
 * suggest or compute targets for you.
 */
export function TargetsEditor({ s, close }: { s: NutritionSettings; close: () => void }) {
  const router = useRouter();
  const [t, setT] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map(([k]) => [k, s.targets[k] === null ? "" : String(s.targets[k])])));
  const [meals, setMeals] = useState(s.meals);
  const [water, setWater] = useState(s.waterTargetMl === null ? "" : String(s.waterTargetMl));
  const [quick, setQuick] = useState(s.waterQuickMl.join(", "));
  const [scope, setScope] = useState(s.searchScope);
  const [contact, setContact] = useState(s.offContact ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const bad = FIELDS.some(([k]) => Number.isNaN(parseNum(t[k]!))) || Number.isNaN(parseNum(water));
  const save = () => start(async () => {
    const targets = Object.fromEntries(FIELDS.map(([k]) => [k, parseNum(t[k]!)]));
    const quickMl = quick.split(/[,\s]+/).map(Number).filter((x) => x >= 10 && x <= 3000).slice(0, 4);
    const r = await post("/api/food/settings", {
      targets, meals: meals.map((m) => ({ ...m, name: m.name.trim() })).filter((m) => m.name), waterTargetMl: parseNum(water),
      waterQuickMl: quickMl.length ? quickMl : undefined, searchScope: scope, offContact: contact.trim() || null,
    });
    if (!r.ok) { setErr(`${r.error} Targets: calories 500–10 000, grams within sensible limits; water 250–10 000 ml.`); return; }
    router.refresh(); close();
  });
  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (!bad) save(); }}>
      <div>
        <div className="mb-1.5 text-[13px] font-semibold text-ink-3">Daily targets (optional)</div>
        <div className="rounded-[18px] bg-[var(--fill)] px-3 py-1">
          {FIELDS.map(([k, l, u]) => (
            <label key={k} className="flex items-center gap-3 py-1.5">
              <span className="flex-1 text-[15px] font-medium">{l}</span>
              <input inputMode="numeric" aria-label={`${l} target in ${u}`} placeholder="not set" value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} className={cx(fieldCls, "w-28 text-right")} />
              <span className="w-8 text-[13px] text-ink-3">{u}</span>
            </label>
          ))}
        </div>
        <p className="mt-1.5 px-1 text-[12px] text-ink-3">Set them from your own plan or a professional’s advice. Leave empty for no target.</p>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-ink-3">Meals</span>
          {meals.length < 8 && <button type="button" className="pressable text-[13px] font-semibold text-ink-2" onClick={() => setMeals([...meals, { id: `m-${Date.now().toString(36)}`, name: "" }])}>+ Add meal</button>}
        </div>
        {meals.map((m, i) => (
          <div key={m.id} className="mb-2 flex items-center gap-2">
            <input aria-label={`Meal ${i + 1} name`} maxLength={30} value={m.name} placeholder="Meal name" onChange={(e) => setMeals(meals.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)))} className={cx(fieldCls.replace("num ", ""), "flex-1")} />
            <button type="button" aria-label={`Move ${m.name || "meal"} up`} disabled={i === 0} onClick={() => setMeals(meals.map((x, j) => (j === i - 1 ? meals[i]! : j === i ? meals[i - 1]! : x)))} className="pressable grid size-9 place-items-center rounded-full text-ink-3 disabled:opacity-30"><Icon name="chevronLeft" size={16} className="rotate-90" /></button>
            <button type="button" aria-label={`Remove ${m.name || "meal"}`} disabled={meals.length === 1} onClick={() => setMeals(meals.filter((x) => x.id !== m.id))} className="pressable grid size-9 place-items-center rounded-full text-ink-3 disabled:opacity-30"><Icon name="close" size={16} /></button>
          </div>
        ))}
        <p className="px-1 text-[12px] text-ink-3">Entries in a removed meal are kept and still shown on their day.</p>
      </div>

      <div className="grid gap-2">
        <span className="text-[13px] font-semibold text-ink-3">Water</span>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-[12px] text-ink-3">Daily target (ml)<input inputMode="numeric" aria-label="Water target in ml" placeholder="not set" value={water} onChange={(e) => setWater(e.target.value)} className={fieldCls} /></label>
          <label className="grid gap-1 text-[12px] text-ink-3">Quick amounts (ml)<input aria-label="Water quick amounts in ml, comma separated" value={quick} onChange={(e) => setQuick(e.target.value)} className={fieldCls} /></label>
        </div>
      </div>

      <div className="grid gap-2">
        <span className="text-[13px] font-semibold text-ink-3">Open Food Facts search</span>
        <div className="flex gap-1.5" role="group" aria-label="Search scope">
          <button type="button" className={chipCls(scope === "belgium")} aria-pressed={scope === "belgium"} onClick={() => setScope("belgium")}>Products sold in Belgium</button>
          <button type="button" className={chipCls(scope === "world")} aria-pressed={scope === "world"} onClick={() => setScope("world")}>All countries</button>
        </div>
        <label className="grid gap-1 text-[12px] text-ink-3">Contact sent to Open Food Facts (optional)
          <input aria-label="Contact for Open Food Facts (optional)" placeholder="none: Baseline identifies itself without personal data" value={contact} onChange={(e) => setContact(e.target.value)} className={fieldCls.replace("num ", "")} />
        </label>
        <p className="px-1 text-[12px] text-ink-3">Open Food Facts asks apps to identify themselves. By default Baseline sends only its name and version. Add an e-mail address only if you want them to be able to reach you about your usage.</p>
      </div>

      {/* rc.11: always reachable, also with the keyboard open (the error stays next to it). */}
      <SheetFooter>
        {err && <p role="alert" className="mb-2 text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{err}</p>}
        <button type="submit" disabled={bad || pending} className={cx(primaryBtn, "w-full")}>{pending ? "Saving…" : "Save"}</button>
      </SheetFooter>
    </form>
  );
}

export function TargetsSheet({ s }: { s: NutritionSettings }) {
  return (
    <Sheet title="Targets & meals" triggerLabel="Targets and meals" triggerClassName="glass glass-pill grid size-10 place-items-center" trigger={<Icon name="settings" size={20} />}>
      {(close) => <TargetsEditor s={s} close={close} />}
    </Sheet>
  );
}
