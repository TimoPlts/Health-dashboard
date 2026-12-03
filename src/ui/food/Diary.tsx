"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Meal } from "@/lib/nutrition/settings";
import type { DiaryEntryView, NutritionDayView } from "@/server/analytics/nutrition";
import { entryNutrients } from "@/lib/nutrition/diary";
import { EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";
import { Sheet } from "../controls";
import { Icon } from "../icons";
import { cx } from "../kit";
import { FoodLogger, type PickerData } from "./FoodLogger";
import { chipCls, fieldCls, gText, kcalText, parseNum, post, primaryBtn, secondaryBtn, shiftDay, unitLabel } from "./shared";

type MealView = NutritionDayView["meals"][number];

/** One meal: its entries with totals, "+ Add food", and copy actions. */
export function MealSection({ m, date, today, meals, picker }: { m: MealView; date: string; today: string; meals: Meal[]; picker: PickerData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const t = m.eaten.values;
  const copyFrom = (from: string) => start(async () => {
    const r = await post<{ ids: string[] }>("/api/food/diary", { action: "copyMeal", fromDate: from, meal: m.id, toDate: date });
    setMsg(r.ok ? (r.data.ids.length ? `Copied ${r.data.ids.length} from ${from === shiftDay(date, -1) ? "the day before" : from}` : "Nothing to copy from that day.") : r.error);
    router.refresh();
  });
  return (
    <section aria-label={m.name} className="surface rise overflow-hidden rounded-[var(--radius-lg)]">
      <div className="flex items-center gap-3 px-4 pt-3.5 pb-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-bold">{m.name}</h2>
          <p className="num text-[12px] text-ink-3">{m.eaten.count ? `${kcalText(t.kcal)} kcal · P ${gText(t.protein)} · C ${gText(t.carbs)} · F ${gText(t.fat)}` : m.planned.count ? `${kcalText(m.planned.values.kcal)} kcal planned` : "Nothing logged"}</p>
        </div>
        <Sheet title={`${m.name}: more`} triggerLabel={`More actions for ${m.name}`} triggerClassName="hit grid size-9 place-items-center rounded-full bg-[var(--fill-2)] text-ink-2" trigger={<Icon name="more" size={18} strokeWidth={2.4} />}>
          {(close) => <MealMenu m={m} date={date} today={today} meals={meals} close={close} onCopyFrom={(d) => { copyFrom(d); close(); }} />}
        </Sheet>
      </div>
      {m.entries.length > 0 && (
        <ul className="list">
          {m.entries.map((e) => <EntryRow key={e.id} e={e} date={date} today={today} meals={meals} />)}
        </ul>
      )}
      <div className="flex items-center gap-2 px-3 pb-3 pt-1.5">
        <Sheet title={`Add to ${m.name}`} triggerClassName="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fill-2)] px-3.5 text-[14px] font-semibold" trigger={<><Icon name="plus" size={16} strokeWidth={2.4} />Add food</>} dragToDismiss={false}>
          {(close) => <FoodLogger date={date} today={today} meal={m.id} meals={meals} picker={picker} close={close} />}
        </Sheet>
        <Sheet title="Scan a barcode" triggerLabel={`Scan a barcode into ${m.name}`} triggerClassName="grid size-10 place-items-center rounded-full bg-[var(--fill-2)]" trigger={<Icon name="scan" size={18} strokeWidth={2} />} dragToDismiss={false}>
          {(close) => <FoodLogger date={date} today={today} meal={m.id} meals={meals} picker={picker} close={close} startWith="scan" />}
        </Sheet>
        {m.entries.length === 0 && <button type="button" disabled={pending} onClick={() => copyFrom(shiftDay(date, -1))} className="pressable ml-auto text-[13px] font-semibold text-ink-2">{pending ? "Copying…" : "Same as yesterday"}</button>}
      </div>
      {msg && <p role="status" className="px-4 pb-3 text-[12px] text-ink-3">{msg}</p>}
    </section>
  );
}

function MealMenu({ m, date, today, meals, close, onCopyFrom }: { m: MealView; date: string; today: string; meals: Meal[]; close: () => void; onCopyFrom: (d: string) => void }) {
  const router = useRouter();
  const [from, setFrom] = useState(shiftDay(date, -1));
  const [to, setTo] = useState(shiftDay(date, 1));
  const [name, setName] = useState(`${m.name} ${date.slice(5)}`);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ids = m.entries.map((e) => e.id);
  const run = (body: object, ok: string) => start(async () => { const r = await post("/api/food/diary", body); setMsg(r.ok ? ok : r.error); router.refresh(); });
  const saveMeal = () => start(async () => {
    const items = m.entries.filter((e) => e.foodId && e.kind !== "quick").map((e) => ({ foodId: e.foodId, amount: { quantity: e.quantity, unit: e.unit, servingLabel: e.servingLabel } }));
    if (!items.length) { setMsg("Only foods from your library can be saved in a meal (not quick entries)."); return; }
    const r = await post("/api/food/recipes", { action: "create", recipe: { kind: "meal", name: name.trim() || m.name, note: null, cookedGrams: null, servings: 1, items } });
    setMsg(r.ok ? "Saved. Find it under Recipes & meals when adding food." : r.error);
  });
  return (
    <div className="flex flex-col gap-4 pb-2">
      <div className="grid gap-2">
        <span className="text-[13px] font-semibold text-ink-3">Copy this meal from another day</span>
        <div className="flex gap-2"><input type="date" aria-label="Copy from day" value={from} onChange={(e) => setFrom(e.target.value)} className={cx(fieldCls, "flex-1")} />
          <button type="button" className={secondaryBtn} onClick={() => onCopyFrom(from)}>Copy here</button></div>
      </div>
      {ids.length > 0 && (
        <>
          <div className="grid gap-2">
            <span className="text-[13px] font-semibold text-ink-3">Copy this meal to</span>
            <div className="flex gap-2"><input type="date" aria-label="Copy to day" value={to} onChange={(e) => setTo(e.target.value)} className={cx(fieldCls, "flex-1")} />
              <button type="button" disabled={pending} className={secondaryBtn} onClick={() => run({ action: "copy", ids, toDate: to }, to > today ? "Copied as planned." : "Copied.")}>Copy</button></div>
          </div>
          <div className="grid gap-2">
            <span className="text-[13px] font-semibold text-ink-3">Save as a meal to log in one tap</span>
            <div className="flex gap-2"><input aria-label="Meal name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={cx(fieldCls.replace("num ", ""), "flex-1")} />
              <button type="button" disabled={pending} className={secondaryBtn} onClick={saveMeal}>Save</button></div>
          </div>
          {m.entries.some((e) => e.status === "planned") && date <= today && (
            <button type="button" disabled={pending} className={secondaryBtn} onClick={() => start(async () => {
              for (const e of m.entries.filter((x) => x.status === "planned")) await post("/api/food/diary", { action: "update", id: e.id, status: "eaten" });
              setMsg("Marked as eaten."); router.refresh();
            })}>Mark planned foods as eaten</button>
          )}
          <button type="button" disabled={pending} className="pressable h-11 rounded-full text-[14px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]" onClick={() => { if (confirm(`Delete all ${ids.length} entries in ${m.name}?`)) run({ action: "delete", ids }, "Deleted."); }}>Delete all entries in {m.name}</button>
        </>
      )}
      {msg && <p role="status" className="text-[13px] text-ink-2">{msg}</p>}
      <button type="button" onClick={close} className={primaryBtn}>Done</button>
      <span className="sr-only">{meals.length} meals</span>
    </div>
  );
}

function EntryRow({ e, date, today, meals }: { e: DiaryEntryView; date: string; today: string; meals: Meal[] }) {
  return (
    <li>
      <Sheet title="Edit entry" triggerClassName="hoverable block w-full text-left" trigger={
        <div className="flex min-h-[54px] items-center gap-3 px-4 py-2">
          <span className="min-w-0 flex-1">
            <span className={cx("block truncate text-[15px] font-semibold", e.status === "planned" && "text-ink-2")}>{e.name}</span>
            <span className="block truncate text-[12px] text-ink-3">{[e.status === "planned" ? "Planned" : null, unitLabel(e.unit, e.quantity, e.servingLabel), e.brand, e.time].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="text-right">
            <span className={cx("num block text-[15px] font-semibold", e.nutrients.kcal === null && "text-warn")}>{e.nutrients.kcal === null ? "? kcal" : `${kcalText(e.nutrients.kcal)}`}</span>
            <span className="num block text-[11px] text-ink-3">P {gText(e.nutrients.protein)} · C {gText(e.nutrients.carbs)} · F {gText(e.nutrients.fat)}</span>
          </span>
        </div>
      }>
        {(close) => <EntryEditor e={e} date={date} today={today} meals={meals} close={close} />}
      </Sheet>
    </li>
  );
}

function EntryEditor({ e, date, today, meals, close }: { e: DiaryEntryView; date: string; today: string; meals: Meal[]; close: () => void }) {
  const router = useRouter();
  const base = e.basis === "100ml" ? "ml" : e.basis === "100g" ? "g" : "serving";
  const [unit, setUnit] = useState(e.unit);
  const [qty, setQty] = useState(String(e.quantity));
  const [meal, setMeal] = useState(e.meal);
  const [day, setDay] = useState(date);
  const [status, setStatus] = useState(e.status);
  const [time, setTime] = useState(e.time ?? "");
  const [quick, setQuick] = useState({ name: e.name, kcal: String(e.per.kcal ?? ""), protein: String(e.per.protein ?? ""), carbs: String(e.per.carbs ?? ""), fat: String(e.per.fat ?? "") });
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const q = parseNum(qty);
  const valid = q !== null && !Number.isNaN(q) && q > 0;
  const preview = valid ? entryNutrients({ basis: e.basis, per: { ...EMPTY_NUTRIENTS, ...e.per }, quantity: q!, unit, servingAmount: e.servingAmount }) : null;
  const save = () => start(async () => {
    const values = e.kind === "quick" ? { ...EMPTY_NUTRIENTS, kcal: parseNum(quick.kcal), protein: parseNum(quick.protein), carbs: parseNum(quick.carbs), fat: parseNum(quick.fat) } : undefined;
    const r = await post("/api/food/diary", {
      action: "update", id: e.id, amount: e.kind === "quick" ? undefined : { quantity: q, unit, servingLabel: unit === "serving" ? e.servingLabel : null },
      meal, date: day, status: day > today ? "planned" : status, time: time || null, values, name: e.kind === "quick" ? quick.name : undefined,
    });
    if (!r.ok) { setErr(r.error); return; }
    router.refresh(); close();
  });
  const act = (body: object) => start(async () => { const r = await post("/api/food/diary", body); if (!r.ok) { setErr(r.error); return; } router.refresh(); close(); });

  return (
    <div className="flex flex-col gap-4 pb-2">
      <div>
        <div className="text-[17px] font-bold">{e.name}</div>
        {e.brand && <div className="text-[13px] text-ink-3">{e.brand}</div>}
        <p className="mt-1 text-[12px] text-ink-3">Values are as logged. Editing the food later does not change this entry.</p>
      </div>
      {e.kind === "quick" ? (
        <div className="grid grid-cols-2 gap-2">
          <input aria-label="Description" value={quick.name} maxLength={60} onChange={(x) => setQuick({ ...quick, name: x.target.value })} className={cx(fieldCls.replace("num ", ""), "col-span-2")} />
          {(["kcal", "protein", "carbs", "fat"] as const).map((k) => (
            <label key={k} className="grid gap-1 text-[12px] font-semibold text-ink-3">{k === "kcal" ? "Calories (kcal)" : `${k[0]!.toUpperCase()}${k.slice(1)} (g)`}
              <input inputMode="decimal" aria-label={k} value={quick[k]} onChange={(x) => setQuick({ ...quick, [k]: x.target.value })} className={fieldCls} />
            </label>
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Unit">
            {e.basis !== "serving" && <button type="button" className={chipCls(unit === base)} onClick={() => { if (unit === "serving" && e.servingAmount && valid) setQty(String(Math.round(q! * e.servingAmount))); setUnit(base as "g" | "ml"); }}>{base}</button>}
            {(e.servingAmount || e.basis === "serving") && <button type="button" className={chipCls(unit === "serving")} onClick={() => { if (unit !== "serving" && e.servingAmount && valid) setQty(String(Math.round((q! / e.servingAmount) * 100) / 100)); setUnit("serving"); }}>{e.servingLabel ?? "serving"}</button>}
          </div>
          <div className="flex items-center gap-2">
            <input inputMode="decimal" aria-label="Amount" value={qty} onFocus={(x) => x.currentTarget.select()} onChange={(x) => setQty(x.target.value)} className={cx(fieldCls, "h-14 flex-1 text-center text-[26px] font-bold")} />
            <span className="w-16 text-[15px] font-semibold text-ink-3">{unit === "serving" ? "×" : unit}</span>
          </div>
          <p className="num text-center text-[13px] text-ink-2">{preview ? `${kcalText(preview.kcal)} kcal · P ${gText(preview.protein)} g · C ${gText(preview.carbs)} g · F ${gText(preview.fat)} g` : "—"}</p>
        </>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Move to meal">
        {meals.map((m) => <button key={m.id} type="button" className={chipCls(meal === m.id)} aria-pressed={meal === m.id} onClick={() => setMeal(m.id)}>{m.name}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-[12px] font-semibold text-ink-3">Day<input type="date" aria-label="Day" value={day} onChange={(x) => x.target.value && setDay(x.target.value)} className={fieldCls} /></label>
        <label className="grid gap-1 text-[12px] font-semibold text-ink-3">Time (optional)<input type="time" aria-label="Time" value={time} onChange={(x) => setTime(x.target.value)} className={fieldCls} /></label>
      </div>
      {day <= today && (
        <div className="flex gap-1.5" role="group" aria-label="Status">
          <button type="button" className={chipCls(status === "eaten")} aria-pressed={status === "eaten"} onClick={() => setStatus("eaten")}>Eaten</button>
          <button type="button" className={chipCls(status === "planned")} aria-pressed={status === "planned"} onClick={() => setStatus("planned")}>Planned</button>
        </div>
      )}
      {err && <p role="alert" className="text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{err}</p>}
      <button type="button" disabled={pending || (e.kind !== "quick" && !valid)} onClick={save} className={primaryBtn}>{pending ? "Saving…" : "Save changes"}</button>
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={() => act({ action: "copy", ids: [e.id], toDate: today })} className={cx(secondaryBtn, "flex-1")}><Icon name="copy" size={16} />Copy to today</button>
        <button type="button" disabled={pending} onClick={() => act({ action: "delete", ids: [e.id] })} className={cx(secondaryBtn, "flex-1 text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]")}><Icon name="trash" size={16} />Delete</button>
      </div>
    </div>
  );
}

/** Day-level actions: mark the log complete (only complete days count in averages and energy balance), copy a day. */
export function DayActions({ date, today, complete, empty }: { date: string; today: string; complete: boolean; empty: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const toggle = () => start(async () => { const r = await post("/api/food/diary", { action: "complete", date, complete: !complete }); if (!r.ok) setMsg(r.error); router.refresh(); });
  const copyDay = () => start(async () => {
    const r = await post<{ ids: string[] }>("/api/food/diary", { action: "copyDay", fromDate: shiftDay(date, -1), toDate: date });
    setMsg(r.ok ? (r.data.ids.length ? `Copied ${r.data.ids.length} entries from the day before${date > today ? " as planned" : ""}.` : "The day before has no entries.") : r.error);
    router.refresh();
  });
  return (
    <div className="flex flex-col gap-2">
      {date <= today && (
        <button type="button" disabled={pending || empty} onClick={toggle} aria-pressed={complete}
          className={cx("pressable flex min-h-[52px] items-center gap-3 rounded-[var(--radius-md)] px-4 text-left", complete ? "bg-[color-mix(in_oklab,var(--ok)_16%,transparent)]" : "bg-[var(--fill-2)]", empty && "opacity-50")}>
          <span className={cx("grid size-7 shrink-0 place-items-center rounded-full border-2", complete ? "border-transparent bg-[var(--ok)] text-white" : "border-[var(--ink-4)]")}>{complete && <Icon name="check" size={15} strokeWidth={3} />}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{complete ? "Day logged completely" : "Mark day as complete"}</span>
            <span className="block text-[12px] text-ink-3">{complete ? "Counts in averages and energy balance." : "Only complete days count in averages and energy balance."}</span>
          </span>
        </button>
      )}
      {empty && <button type="button" disabled={pending} onClick={copyDay} className={secondaryBtn}><Icon name="copy" size={16} />Copy the day before</button>}
      {msg && <p role="status" className="text-[12px] text-ink-3">{msg}</p>}
    </div>
  );
}

/** Water: quick-add buttons, custom amount, today's entries (removable). Kept apart from food energy. */
export function WaterCard({ date, today, water, compact }: { date: string; today: string; water: NutritionDayView["water"]; compact?: boolean }) {
  const router = useRouter();
  const [custom, setCustom] = useState("");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const add = (ml: number) => start(async () => { const r = await post("/api/food/water", { action: "add", date, ml }); if (!r.ok) setErr(r.error); else { setErr(null); setCustom(""); } router.refresh(); });
  const del = (id: string) => start(async () => { await post("/api/food/water", { action: "delete", id }); router.refresh(); });
  const pct = water.targetMl ? Math.min(1, water.ml / water.targetMl) : null;
  const c = parseNum(custom);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <span className="num text-[22px] font-bold">{(water.ml / 1000).toFixed(2)} <span className="text-[13px] font-semibold text-ink-3">L</span></span>
        <span className="text-[13px] text-ink-3">{water.targetMl ? `of ${(water.targetMl / 1000).toFixed(1)} L target` : "No target set"}</span>
      </div>
      {pct !== null && <div className="h-2 overflow-hidden rounded-full bg-[var(--track)]" role="progressbar" aria-label="Water toward target" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)}><div className="h-full rounded-full bg-[var(--vitals)]" style={{ width: `${Math.max(2, pct * 100)}%` }} /></div>}
      {date <= today && (
        <div className="flex flex-wrap items-center gap-2">
          {water.quick.map((ml) => <button key={ml} type="button" disabled={pending} onClick={() => add(ml)} aria-label={`Add ${ml} ml of water`} className="pressable h-10 rounded-full bg-[var(--fill-2)] px-3.5 text-[14px] font-semibold">+{ml} ml</button>)}
          <span className="flex items-center gap-1.5">
            <input inputMode="numeric" aria-label="Custom water amount in ml" placeholder="ml" value={custom} onChange={(e) => setCustom(e.target.value)} className={cx(fieldCls.replace("w-full ", ""), "h-10 w-20")} />
            <button type="button" disabled={pending || !c || Number.isNaN(c)} onClick={() => add(c!)} className="pressable h-10 rounded-full bg-tint px-3 text-[14px] font-semibold text-on-tint disabled:opacity-40">Add</button>
          </span>
        </div>
      )}
      {err && <p role="alert" className="text-[12px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{err}</p>}
      {!compact && water.entries.length > 0 && (
        <p className="flex flex-wrap gap-1.5 text-[12px] text-ink-3">
          {water.entries.map((w) => <button key={w.id} type="button" onClick={() => del(w.id)} aria-label={`Remove ${w.ml} ml at ${w.time}`} className="pressable rounded-full bg-[var(--fill)] px-2 py-1">{w.ml} ml · {w.time} ×</button>)}
        </p>
      )}
    </div>
  );
}
