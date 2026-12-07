"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SUPPLEMENT_UNITS, TIMES_OF_DAY, TIME_LABEL, type TimeOfDay } from "@/lib/supplements";
import { WEEK_ORDER, WEEKDAY_SHORT } from "@/lib/nutrition/routines";
import { EMPTY_NUTRIENTS, type Nutrients } from "@/lib/nutrition/nutrients";
import { Sheet, SheetFooter } from "./controls";
import { Icon } from "./icons";
import { cx } from "./kit";
import { chipCls, fieldCls, parseNum, post, primaryBtn, secondaryBtn } from "./food/shared";

/** A supplement as pages pass it to the client. */
export interface SupplementView {
  id: string; name: string; brand: string | null; dose: number; unit: string; timeOfDay: TimeOfDay | null; note: string | null; weekdays: number[];
  nutrients: Nutrients | null; countNutrients: boolean; archived: boolean;
}
export interface ChecklistRow { supplement: SupplementView; scheduled: boolean; state: "planned" | "taken" | "skipped" | null; dose: number | null; unit: string | null }

const errText = "text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]";
const doseText = (n: number, u: string) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(/0+$/, "")} ${u}`;

/**
 * A day's supplements: tick off what you took (with the actual dose if it differs), skip, or undo. "Mark all as
 * taken" asks first. Nothing here is advice; Baseline only records what you decided.
 */
export function SupplementChecklist({ rows, date, today, compact }: { rows: ChecklistRow[]; date: string; today: string; compact?: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const call = (body: object) => start(async () => { setErr(null); const r = await post("/api/supplements", body); if (!r.ok) setErr(r.error); router.refresh(); });
  const planned = rows.filter((r) => r.state === "planned");
  const future = date > today;
  if (!rows.length) return <p className="px-1 text-[13px] text-ink-3">Nothing scheduled{date === today ? " today" : " on this day"}.</p>;
  return (
    <div className="flex flex-col gap-2">
      <ul className="list overflow-hidden rounded-[18px] bg-[var(--fill)]">
        {rows.map((r) => {
          const s = r.supplement;
          const label = r.state === "taken" ? `Taken${r.dose !== null && (r.dose !== s.dose || r.unit !== s.unit) ? `: ${doseText(r.dose, r.unit ?? s.unit)}` : ""}` : r.state === "skipped" ? "Skipped" : "Planned";
          return (
            <li key={s.id} className="flex min-h-[56px] items-center gap-3 px-3 py-2">
              <button type="button" disabled={pending || future} aria-pressed={r.state === "taken"} aria-label={r.state === "taken" ? `Undo ${s.name} taken` : `Mark ${s.name} as taken`}
                onClick={() => call(r.state === "taken" ? { action: "clear", id: s.id, date } : { action: "record", id: s.id, date, status: "taken" })}
                className={cx("pressable grid size-9 shrink-0 place-items-center rounded-full border-2", r.state === "taken" ? "border-transparent bg-[var(--ok)] text-white" : "border-[var(--ink-4)]", future && "opacity-40")}>
                {r.state === "taken" && <Icon name="check" size={16} strokeWidth={3} />}
              </button>
              <span className="min-w-0 flex-1">
                <span className={cx("block truncate text-[15px] font-semibold", r.state === "skipped" && "text-ink-3 line-through")}>{s.name}</span>
                <span className="block truncate text-[12px] text-ink-3">{[doseText(s.dose, s.unit), s.timeOfDay ? TIME_LABEL[s.timeOfDay] : null, label, !r.scheduled ? "extra" : null].filter(Boolean).join(" · ")}</span>
              </span>
              {!compact && !future && (
                <Sheet title={s.name} triggerLabel={`More for ${s.name}`} triggerClassName="hit grid size-9 shrink-0 place-items-center rounded-full bg-[var(--fill-2)] text-ink-2" trigger={<Icon name="more" size={18} strokeWidth={2.4} />}>
                  {(close) => <RecordSheet row={r} date={date} close={close} />}
                </Sheet>
              )}
            </li>
          );
        })}
      </ul>
      {planned.length > 1 && !future && (
        <button type="button" disabled={pending} className={secondaryBtn}
          onClick={() => { if (confirm(`Mark ${planned.length} planned supplements as taken (planned doses)?\n${planned.map((p) => `• ${p.supplement.name} ${doseText(p.supplement.dose, p.supplement.unit)}`).join("\n")}`)) call({ action: "takeAll", date, confirm: true }); }}>
          <Icon name="check" size={16} strokeWidth={2.6} />Mark all {planned.length} as taken
        </button>
      )}
      {err && <p role="alert" className={errText}>{err}</p>}
    </div>
  );
}

function RecordSheet({ row, date, close }: { row: ChecklistRow; date: string; close: () => void }) {
  const router = useRouter();
  const s = row.supplement;
  const [dose, setDose] = useState(String(row.dose ?? s.dose));
  const [unit, setUnit] = useState(row.unit ?? s.unit);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const d = parseNum(dose);
  const send = (body: object) => start(async () => { const r = await post("/api/supplements", body); if (!r.ok) { setErr(r.error); return; } router.refresh(); close(); });
  return (
    <div className="flex flex-col gap-3 pb-2">
      <p className="text-[13px] text-ink-3">Planned: {doseText(s.dose, s.unit)}. Record what you actually took.</p>
      <div className="flex gap-2">
        <input inputMode="decimal" aria-label="Dose taken" value={dose} onChange={(e) => setDose(e.target.value)} className={cx(fieldCls, "flex-1")} />
        <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={cx(fieldCls, "w-32")}>{SUPPLEMENT_UNITS.map((u) => <option key={u}>{u}</option>)}</select>
      </div>
      <button type="button" disabled={pending || !d || Number.isNaN(d) || d <= 0} onClick={() => send({ action: "record", id: s.id, date, status: "taken", dose: d, unit })} className={primaryBtn}>Taken</button>
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={() => send({ action: "record", id: s.id, date, status: "skipped" })} className={cx(secondaryBtn, "flex-1")}>Skipped</button>
        {row.state !== "planned" && row.state !== null && <button type="button" disabled={pending} onClick={() => send({ action: "clear", id: s.id, date })} className={cx(secondaryBtn, "flex-1")}>Undo</button>}
      </div>
      {err && <p role="alert" className={errText}>{err}</p>}
    </div>
  );
}

/** Add or edit a supplement. Every value is yours; nothing is suggested. Unknown nutrients stay empty (unknown). */
export function SupplementForm({ initial, close }: { initial?: SupplementView; close: () => void }) {
  const router = useRouter();
  const [v, setV] = useState({
    name: initial?.name ?? "", brand: initial?.brand ?? "", dose: initial ? String(initial.dose) : "", unit: initial?.unit ?? "g", timeOfDay: initial?.timeOfDay ?? null as TimeOfDay | null,
    note: initial?.note ?? "", weekdays: initial?.weekdays ?? [0, 1, 2, 3, 4, 5, 6], countNutrients: initial?.countNutrients ?? false,
    kcal: initial?.nutrients?.kcal?.toString() ?? "", protein: initial?.nutrients?.protein?.toString() ?? "", carbs: initial?.nutrients?.carbs?.toString() ?? "", fat: initial?.nutrients?.fat?.toString() ?? "",
  });
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dose = parseNum(v.dose);
  const nums = (["kcal", "protein", "carbs", "fat"] as const).map((k) => parseNum(v[k]));
  const anyNutrient = nums.some((n) => n !== null && !Number.isNaN(n));
  const bad = !v.name.trim() || dose === null || Number.isNaN(dose) || dose <= 0 || nums.some((n) => Number.isNaN(n));
  const save = () => start(async () => {
    const nutrients = anyNutrient ? { ...EMPTY_NUTRIENTS, kcal: nums[0], protein: nums[1], carbs: nums[2], fat: nums[3] } : null;
    const supplement = { name: v.name, brand: v.brand.trim() || null, dose, unit: v.unit, timeOfDay: v.timeOfDay, note: v.note.trim() || null, weekdays: v.weekdays, nutrients, countNutrients: anyNutrient && v.countNutrients };
    const r = await post("/api/supplements", initial ? { action: "update", id: initial.id, supplement } : { action: "create", supplement });
    if (!r.ok) { setErr(r.error); return; }
    router.refresh(); close();
  });
  const act = (body: object, q?: string) => start(async () => { if (q && !confirm(q)) return; const r = await post("/api/supplements", body); if (!r.ok) { setErr(r.error); return; } router.refresh(); close(); });
  const tog = (d: number) => setV({ ...v, weekdays: v.weekdays.includes(d) ? v.weekdays.filter((x) => x !== d) : [...v.weekdays, d] });
  return (
    <form className="flex flex-col gap-3 pb-2" onSubmit={(e) => { e.preventDefault(); if (!bad) save(); }}>
      <input aria-label="Name" placeholder="Name, e.g. Creatine" maxLength={60} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={fieldCls.replace("num ", "")} />
      <input aria-label="Brand (optional)" placeholder="Brand (optional)" maxLength={60} value={v.brand} onChange={(e) => setV({ ...v, brand: e.target.value })} className={fieldCls.replace("num ", "")} />
      <div className="flex gap-2">
        <input inputMode="decimal" aria-label="Dose" placeholder="Dose" value={v.dose} onChange={(e) => setV({ ...v, dose: e.target.value })} className={cx(fieldCls, "flex-1")} />
        <select aria-label="Unit" value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} className={cx(fieldCls, "w-32")}>{SUPPLEMENT_UNITS.map((u) => <option key={u}>{u}</option>)}</select>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Time of day">
        <button type="button" className={chipCls(v.timeOfDay === null)} aria-pressed={v.timeOfDay === null} onClick={() => setV({ ...v, timeOfDay: null })}>Any time</button>
        {TIMES_OF_DAY.map((t) => <button key={t} type="button" className={chipCls(v.timeOfDay === t)} aria-pressed={v.timeOfDay === t} onClick={() => setV({ ...v, timeOfDay: t })}>{TIME_LABEL[t]}</button>)}
      </div>
      <div>
        <div className="mb-1.5 text-[12px] font-semibold text-ink-3">Days</div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
          {WEEK_ORDER.map((d) => <button key={d} type="button" className={chipCls(v.weekdays.includes(d))} aria-pressed={v.weekdays.includes(d)} onClick={() => tog(d)}>{WEEKDAY_SHORT[d]}</button>)}
        </div>
        <p className="mt-1 text-[12px] text-ink-3">No days = only when a daily routine plans it or you add it.</p>
      </div>
      <details className="group rounded-[14px] bg-[var(--fill)] px-3 py-1">
        <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-1 text-[13px] font-semibold text-ink-2 [&::-webkit-details-marker]:hidden">Calories and macros per dose (optional)<Icon name="chevronRight" size={13} strokeWidth={2.4} className="transition-transform group-open:rotate-90" /></summary>
        <div className="grid grid-cols-2 gap-2 pb-2">
          {([["kcal", "Calories (kcal)"], ["protein", "Protein (g)"], ["carbs", "Carbs (g)"], ["fat", "Fat (g)"]] as const).map(([k, l]) => (
            <label key={k} className="grid gap-1 text-[12px] font-semibold text-ink-3">{l}<input inputMode="decimal" aria-label={l} placeholder="—" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={fieldCls} /></label>
          ))}
        </div>
        <label className="flex items-center gap-2 pb-2 text-[13px]"><input type="checkbox" checked={v.countNutrients} disabled={!anyNutrient} onChange={(e) => setV({ ...v, countNutrients: e.target.checked })} className="size-5" />Count in my daily intake when taken</label>
        <p className="pb-2 text-[12px] text-ink-3">Leave off if you also log this product in the food diary, so it is not counted twice. Empty fields stay unknown.</p>
      </details>
      <input aria-label="Note (optional)" placeholder="Note (optional)" maxLength={300} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} className={fieldCls.replace("num ", "")} />
      {err && <p role="alert" className={errText}>{err}</p>}
      <SheetFooter><button type="submit" disabled={bad || pending} className={primaryBtn}>{initial ? "Save" : "Add supplement"}</button></SheetFooter>
      {initial && (
        <div className="flex gap-2">
          <button type="button" disabled={pending} onClick={() => act({ action: "archive", id: initial.id, archived: !initial.archived })} className={cx(secondaryBtn, "flex-1")}>{initial.archived ? "Use again" : "Stop (keep history)"}</button>
          <button type="button" disabled={pending} onClick={() => act({ action: "delete", id: initial.id }, `Delete ${initial.name} and its whole history?`)} className={cx(secondaryBtn, "flex-1 text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]")}>Delete</button>
        </div>
      )}
    </form>
  );
}

/** The "+" in the Supplements header. */
export function AddSupplementButton() {
  return (
    <Sheet title="New supplement" triggerLabel="Add a supplement" triggerClassName="pressable glass glass-pill grid size-10 place-items-center" trigger={<Icon name="plus" size={20} strokeWidth={2.2} />}>
      {(close) => <SupplementForm close={close} />}
    </Sheet>
  );
}

/** A row of the supplement list; tap to edit. */
export function SupplementRow({ s, detail }: { s: SupplementView; detail: string }) {
  return (
    <Sheet title={s.name} triggerClassName="hoverable block w-full text-left" trigger={
      <span className="flex min-h-[56px] items-center gap-3 px-4 py-2">
        <span className="min-w-0 flex-1">
          <span className={cx("block truncate text-[15px] font-semibold", s.archived && "text-ink-3")}>{s.name}{s.brand ? <span className="font-normal text-ink-3"> · {s.brand}</span> : null}</span>
          <span className="block truncate text-[12px] text-ink-3">{detail}</span>
        </span>
        <Icon name="chevronRight" size={15} strokeWidth={2.4} className="text-ink-4" />
      </span>
    }>
      {(close) => <SupplementForm initial={s} close={close} />}
    </Sheet>
  );
}
