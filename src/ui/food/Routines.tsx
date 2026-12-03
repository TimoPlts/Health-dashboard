"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Meal } from "@/lib/nutrition/settings";
import { entryNutrients, type Basis, type Unit } from "@/lib/nutrition/diary";
import { sumNutrients, type Nutrients } from "@/lib/nutrition/nutrients";
import { WEEK_ORDER, WEEKDAY_SHORT, weekdaysText } from "@/lib/nutrition/routines";
import { Sheet } from "../controls";
import { Icon } from "../icons";
import { cx } from "../kit";
import { FoodLogger, type PickerData } from "./FoodLogger";
import { chipCls, fieldCls, gText, kcalText, parseNum, post, primaryBtn, secondaryBtn, unitLabel } from "./shared";

/** A routine as the pages pass it to the client. */
export interface RoutineSummary {
  id: string; name: string; favourite: boolean; weekdays: number[]; foods: number; supplements: number;
  kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; missingKcal: number;
}
export interface RoutineItemView {
  idx: number; meal: string; foodId: string | null; kind: "food" | "recipe" | "quick"; name: string; brand: string | null;
  basis: Basis; per: Nutrients; quantity: number; unit: Unit; servingLabel: string | null; servingAmount: number | null;
}
export interface SupplementOption { id: string; name: string; dose: number; unit: string }

const errText = "text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]";
const totalsText = (r: Pick<RoutineSummary, "kcal" | "protein" | "missingKcal">) => `${kcalText(r.kcal)} kcal · P ${gText(r.protein)} g${r.missingKcal ? ` · ${r.missingKcal} without kcal` : ""}`;

type Conflict = { planned: number; eaten: number };

/**
 * Apply a routine to a date. Planned by default; "already eaten" only for today or earlier. A day with food asks
 * first (add to it / replace planned food / cancel); applying the same routine twice asks for confirmation. Undo.
 */
export function ApplyRoutine({ routines, date, today, assignedId, close }: { routines: RoutineSummary[]; date: string; today: string; assignedId: string | null; close: () => void }) {
  const router = useRouter();
  const [id, setId] = useState(assignedId ?? routines[0]?.id ?? "");
  const [status, setStatus] = useState<"planned" | "eaten">("planned");
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [done, setDone] = useState<{ msg: string; applicationId: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const r = routines.find((x) => x.id === id);
  const apply = (mode?: "append" | "replace", force?: boolean) => start(async () => {
    setErr(null);
    const res = await post<{ applicationId: string; ids: string[]; supplements: number; replaced: number }>("/api/food/routines", { action: "apply", id, date, status, mode, force });
    if (!res.ok) {
      const d = res.data as { reason?: string; planned?: number; eaten?: number };
      if (d.reason === "conflict") { setConflict({ planned: d.planned ?? 0, eaten: d.eaten ?? 0 }); return; }
      if (d.reason === "duplicate") { setDuplicate(true); return; }
      setErr(res.error); return;
    }
    setConflict(null); setDuplicate(false);
    const parts = [`${res.data.ids.length} ${res.data.ids.length === 1 ? "food" : "foods"} ${status === "planned" ? "planned" : "logged as eaten"}`];
    if (res.data.supplements) parts.push(`${res.data.supplements} supplement${res.data.supplements === 1 ? "" : "s"} scheduled`);
    if (res.data.replaced) parts.push(`${res.data.replaced} planned replaced`);
    setDone({ msg: `${r?.name}: ${parts.join(", ")}.`, applicationId: res.data.applicationId });
    router.refresh();
  });
  const undo = () => start(async () => {
    if (!done) return;
    const res = await post("/api/food/routines", { action: "undo", applicationId: done.applicationId });
    if (res.ok) { setDone(null); router.refresh(); } else setErr(res.error);
  });

  if (!routines.length) return (
    <div className="flex flex-col gap-3 pb-2">
      <p className="text-[14px] text-ink-2">No daily routines yet. Save a day you eat often as a routine, then apply it here in one tap.</p>
      <Link href="/nutrition/routines" className={primaryBtn} onClick={close}>Daily routines</Link>
    </div>
  );
  if (done) return (
    <div className="flex flex-col gap-3 pb-2">
      <p role="status" className="flex items-start gap-2 text-[15px]"><Icon name="check" size={18} strokeWidth={2.6} className="mt-0.5 shrink-0 text-ok" />{done.msg}</p>
      <p className="text-[12px] text-ink-3">Adjust any amount in the diary; the routine itself stays as it is. The day is not marked complete.</p>
      <div className="flex gap-2"><button type="button" disabled={pending} onClick={undo} className={cx(secondaryBtn, "flex-1")}>Undo</button><button type="button" onClick={close} className={cx(primaryBtn, "flex-1")}>Done</button></div>
    </div>
  );
  return (
    <div className="flex flex-col gap-4 pb-2">
      <div className="list overflow-hidden rounded-[18px] bg-[var(--fill)]" role="radiogroup" aria-label="Routine">
        {routines.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={id === x.id} onClick={() => { setId(x.id); setConflict(null); setDuplicate(false); }} className="hoverable flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left">
            <span className={cx("grid size-6 shrink-0 place-items-center rounded-full border-2", id === x.id ? "border-transparent bg-tint text-on-tint" : "border-[var(--ink-4)]")}>{id === x.id && <Icon name="check" size={13} strokeWidth={3} />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{x.name}{x.id === assignedId ? <span className="ml-1.5 text-[12px] font-semibold text-ink-3">for this day</span> : null}</span>
              <span className="num block truncate text-[12px] text-ink-3">{totalsText(x)} · {x.foods} foods{x.supplements ? ` · ${x.supplements} supplements` : ""}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="flex gap-1.5" role="group" aria-label="Log as">
        <button type="button" className={chipCls(status === "planned")} aria-pressed={status === "planned"} onClick={() => setStatus("planned")}>Planned</button>
        {date <= today && <button type="button" className={chipCls(status === "eaten")} aria-pressed={status === "eaten"} onClick={() => setStatus("eaten")}>Already eaten</button>}
      </div>
      <p className="text-[12px] text-ink-3">{status === "planned" ? "Planned food does not count as eaten until you mark it. Supplements are scheduled, not ticked off." : "Everything is logged as eaten now. Supplements are still only scheduled."}</p>
      {conflict && (
        <div role="alert" className="flex flex-col gap-2 rounded-[18px] bg-[color-mix(in_oklab,var(--warn)_12%,transparent)] p-3">
          <p className="text-[14px] font-semibold">This day already has food ({[conflict.eaten ? `${conflict.eaten} eaten` : null, conflict.planned ? `${conflict.planned} planned` : null].filter(Boolean).join(", ")}).</p>
          <button type="button" disabled={pending} onClick={() => apply("append")} className={secondaryBtn}>Add to what is there</button>
          {conflict.planned > 0 && <button type="button" disabled={pending} onClick={() => apply("replace")} className={secondaryBtn}>Replace the {conflict.planned} planned {conflict.planned === 1 ? "food" : "foods"}{conflict.eaten ? " (eaten food stays)" : ""}</button>}
          <button type="button" onClick={() => setConflict(null)} className="pressable h-10 text-[14px] font-semibold text-ink-2">Cancel</button>
        </div>
      )}
      {duplicate && (
        <div role="alert" className="flex flex-col gap-2 rounded-[18px] bg-[color-mix(in_oklab,var(--warn)_12%,transparent)] p-3">
          <p className="text-[14px] font-semibold">{r?.name} is already applied to this day.</p>
          <button type="button" disabled={pending} onClick={() => apply(conflict ? "append" : "append", true)} className={secondaryBtn}>Apply it again anyway</button>
          <button type="button" onClick={() => setDuplicate(false)} className="pressable h-10 text-[14px] font-semibold text-ink-2">Cancel</button>
        </div>
      )}
      {err && <p role="alert" className={errText}>{err}</p>}
      {!conflict && !duplicate && <button type="button" disabled={pending || !id} onClick={() => apply()} className={primaryBtn}>{pending ? "Applying…" : `Apply ${r?.name ?? ""}`}</button>}
    </div>
  );
}

/** Save the day shown as a routine, or start an empty one. */
export function NewRoutine({ date, hasDay }: { date: string; hasDay: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const make = (fromDay: boolean) => start(async () => {
    const n = name.trim() || (fromDay ? "My usual day" : "New routine");
    const r = await post<{ id: string }>("/api/food/routines", fromDay ? { action: "fromDay", date, name: n } : { action: "create", name: n, items: [] });
    if (r.ok) router.push(`/nutrition/routines/${r.data.id}`); else setErr(r.error);
  });
  return (
    <div className="flex flex-col gap-3 pb-2">
      <label className="grid gap-1 text-[12px] font-semibold text-ink-3">Name
        <input value={name} maxLength={60} placeholder="e.g. Training day" onChange={(e) => setName(e.target.value)} className={fieldCls.replace("num ", "")} />
      </label>
      {hasDay && <button type="button" disabled={pending} onClick={() => make(true)} className={primaryBtn}>Save {date} as a routine</button>}
      <button type="button" disabled={pending} onClick={() => make(false)} className={hasDay ? secondaryBtn : primaryBtn}>Start an empty routine</button>
      {hasDay && <p className="text-[12px] text-ink-3">Saves every food of that day (eaten and planned) with its meal and amount, plus the supplements you took or planned.</p>}
      {err && <p role="alert" className={errText}>{err}</p>}
    </div>
  );
}

/** Edit a routine: name, weekdays, foods per meal (amount, remove, add), supplements; live totals. */
export function RoutineEditor({ id, name: name0, favourite: fav0, weekdays: wd0, items, supplementIds, supplements, meals, picker, today, others }: {
  id: string; name: string; favourite: boolean; weekdays: number[]; items: RoutineItemView[]; supplementIds: string[]; supplements: SupplementOption[];
  meals: Meal[]; picker: PickerData; today: string; others: { id: string; name: string; weekdays: number[] }[];
}) {
  const router = useRouter();
  const [name, setName] = useState(name0);
  const [qty, setQty] = useState<Record<number, string>>(Object.fromEntries(items.map((i) => [i.idx, String(i.quantity)])));
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (patch: object, ok?: string) => start(async () => {
    setErr(null);
    const r = await post("/api/food/routines", { action: "update", id, ...patch });
    if (r.ok) { if (ok) setMsg(ok); router.refresh(); } else setErr(r.error);
  });
  const keeps = (except?: number, overrides: Record<number, number> = {}) => items.filter((i) => i.idx !== except).map((i) => ({ keep: i.idx, quantity: overrides[i.idx] ?? i.quantity }));
  const changed = items.filter((i) => { const v = parseNum(qty[i.idx] ?? ""); return v !== null && !Number.isNaN(v) && v > 0 && v !== i.quantity; });
  const invalid = items.some((i) => { const v = parseNum(qty[i.idx] ?? ""); return v === null || Number.isNaN(v) || v <= 0; });
  const preview = sumNutrients(items.map((i) => { const v = parseNum(qty[i.idx] ?? ""); return entryNutrients({ basis: i.basis, per: i.per, quantity: v && v > 0 ? v : i.quantity, unit: i.unit, servingAmount: i.servingAmount }); }));
  const known = new Set(meals.map((m) => m.id));
  const mealList = [...meals, ...[...new Set(items.map((i) => i.meal))].filter((m) => !known.has(m)).map((m) => ({ id: m, name: m }))];
  const toggleDay = (d: number) => send({ weekdays: wd0.includes(d) ? wd0.filter((x) => x !== d) : [...wd0, d] });
  const takenBy = (d: number) => others.find((o) => o.weekdays.includes(d))?.name;
  const addFood = async (foodId: string, amount: { quantity: number; unit: Unit; servingLabel: string | null }, meal: string) => {
    const r = await post("/api/food/routines", { action: "update", id, items: [...keeps(), { foodId, amount, meal }] });
    if (!r.ok) return { ok: false as const, error: r.error };
    router.refresh();
    return { ok: true as const, ids: [] };
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="surface flex flex-col gap-3 rounded-[var(--radius-lg)] p-4">
        <label className="grid gap-1 text-[12px] font-semibold text-ink-3">Name
          <span className="flex gap-2">
            <input aria-label="Routine name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={cx(fieldCls.replace("num ", ""), "flex-1")} />
            {name.trim() && name.trim() !== name0 && <button type="button" disabled={pending} onClick={() => send({ name: name.trim() }, "Renamed.")} className={secondaryBtn}>Save</button>}
          </span>
        </label>
        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-ink-3">Use on</div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Weekdays">
            {WEEK_ORDER.map((d) => {
              const other = !wd0.includes(d) ? takenBy(d) : undefined;
              return <button key={d} type="button" disabled={pending} aria-pressed={wd0.includes(d)} title={other ? `Now: ${other}` : undefined} className={chipCls(wd0.includes(d))} onClick={() => toggleDay(d)}>{WEEKDAY_SHORT[d]}</button>;
            })}
          </div>
          <p className="mt-1.5 text-[12px] text-ink-3">On these days Today and Nutrition offer this routine. Nothing is logged until you apply it. A day belongs to one routine; choosing it here moves it from another.</p>
        </div>
        <button type="button" aria-pressed={fav0} onClick={() => send({ favourite: !fav0 })} className={cx(secondaryBtn, "self-start")}><Icon name="star" size={16} fill={fav0 ? "currentColor" : "none"} />{fav0 ? "Favourite" : "Add to favourites"}</button>
      </section>

      <section className="surface flex flex-col gap-1 rounded-[var(--radius-lg)] p-4" aria-label="Totals">
        <div className="num text-[22px] font-bold">{kcalText(preview.values.kcal)} <span className="text-[13px] font-semibold text-ink-3">kcal</span></div>
        <div className="num text-[13px] text-ink-2">Protein {gText(preview.values.protein)} g · Carbs {gText(preview.values.carbs)} g · Fat {gText(preview.values.fat)} g · Fibre {gText(preview.values.fibre)} g</div>
        {preview.missing.kcal > 0 && <div className="text-[12px] font-semibold text-warn">{preview.missing.kcal} {preview.missing.kcal === 1 ? "food has" : "foods have"} no calories; the total covers the others.</div>}
      </section>

      {mealList.map((m) => {
        const list = items.filter((i) => i.meal === m.id);
        return (
          <section key={m.id} aria-label={m.name} className="surface overflow-hidden rounded-[var(--radius-lg)]">
            <h2 className="px-4 pt-3.5 pb-2 text-[17px] font-bold">{m.name}</h2>
            {list.length > 0 && (
              <ul className="list">
                {list.map((i) => {
                  const v = parseNum(qty[i.idx] ?? "");
                  const n = entryNutrients({ basis: i.basis, per: i.per, quantity: v && v > 0 ? v : i.quantity, unit: i.unit, servingAmount: i.servingAmount });
                  return (
                    <li key={i.idx} className="flex min-h-[56px] items-center gap-2 px-4 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">{i.name}</span>
                        <span className="num block truncate text-[12px] text-ink-3">{kcalText(n.kcal)} kcal · P {gText(n.protein)} g{i.brand ? ` · ${i.brand}` : ""}</span>
                      </span>
                      {i.kind === "quick" ? <span className="text-[13px] text-ink-3">quick</span> : (
                        <label className="flex items-center gap-1">
                          <input inputMode="decimal" aria-label={`Amount of ${i.name}`} value={qty[i.idx] ?? ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setQty({ ...qty, [i.idx]: e.target.value })}
                            className={cx(fieldCls, "h-10 w-20 text-right", (v === null || Number.isNaN(v) || (v !== null && v <= 0)) && "shadow-[0_0_0_2px_var(--danger)]")} />
                          <span className="w-14 truncate text-[12px] text-ink-3">{i.unit === "serving" ? (i.servingLabel ?? "serving") : i.unit}</span>
                        </label>
                      )}
                      <button type="button" disabled={pending} aria-label={`Remove ${i.name}`} onClick={() => send({ items: keeps(i.idx) })} className="pressable grid size-9 shrink-0 place-items-center rounded-full bg-[var(--fill-2)]"><Icon name="trash" size={15} /></button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="px-3 pb-3 pt-1.5">
              <Sheet title={`Add to ${m.name}`} triggerClassName="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--fill-2)] px-3.5 text-[14px] font-semibold" trigger={<><Icon name="plus" size={16} strokeWidth={2.4} />Add food</>} dragToDismiss={false}>
                {(close) => <FoodLogger date={today} today={today} meal={m.id} meals={meals} picker={picker} close={close} submit={addFood} submitLabel="Add to routine" />}
              </Sheet>
            </div>
          </section>
        );
      })}
      {changed.length > 0 && (
        <button type="button" disabled={pending || invalid} onClick={() => send({ items: keeps(undefined, Object.fromEntries(changed.map((i) => [i.idx, parseNum(qty[i.idx]!)!]))) }, "Amounts saved. Days you already logged keep their amounts.")} className={primaryBtn}>
          Save {changed.length} changed {changed.length === 1 ? "amount" : "amounts"}
        </button>
      )}

      <section className="surface flex flex-col gap-2 rounded-[var(--radius-lg)] p-4" aria-label="Supplements">
        <h2 className="text-[17px] font-bold">Supplements</h2>
        {supplements.length === 0 ? <p className="text-[13px] text-ink-3">Add supplements under <Link href="/nutrition/supplements" className="font-semibold underline">Supplements</Link> to include them here.</p> : (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Supplements in this routine">
            {supplements.map((s) => {
              const on = supplementIds.includes(s.id);
              return <button key={s.id} type="button" disabled={pending} aria-pressed={on} className={chipCls(on)} onClick={() => send({ supplementIds: on ? supplementIds.filter((x) => x !== s.id) : [...supplementIds, s.id] })}>{s.name} · {s.dose} {s.unit}</button>;
            })}
          </div>
        )}
        <p className="text-[12px] text-ink-3">Applying the routine schedules these for the day; you tick them off yourself.</p>
      </section>

      {msg && <p role="status" className="text-[13px] text-ink-2">{msg}</p>}
      {err && <p role="alert" className={errText}>{err}</p>}
      <RoutineActions id={id} name={name0} today={today} />
    </div>
  );
}

function RoutineActions({ id, name, today }: { id: string; name: string; today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [date, setDate] = useState(today);
  const run = (action: "duplicate" | "delete") => start(async () => {
    if (action === "delete" && !confirm(`Delete the routine “${name}”? Days you applied it to keep their food.`)) return;
    const r = await post<{ id?: string }>("/api/food/routines", { action, id });
    if (!r.ok) return;
    router.push(action === "duplicate" && r.data.id ? `/nutrition/routines/${r.data.id}` : "/nutrition/routines");
    router.refresh();
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input type="date" aria-label="Apply to day" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={cx(fieldCls, "flex-1")} />
        <Link href={`/nutrition?date=${date}&apply=${id}`} className={secondaryBtn}>Apply to this day</Link>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={() => run("duplicate")} className={cx(secondaryBtn, "flex-1")}><Icon name="copy" size={16} />Duplicate</button>
        <button type="button" disabled={pending} onClick={() => run("delete")} className={cx(secondaryBtn, "flex-1 text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]")}><Icon name="trash" size={16} />Delete</button>
      </div>
    </div>
  );
}

/** Compact routine row for Nutrition and Today: the routine for this day (or all routines) and one Apply. */
export function RoutineRow({ routines, date, today, assigned, applied, autoOpen }: {
  routines: RoutineSummary[]; date: string; today: string; assigned: RoutineSummary | null; applied: { name: string }[]; autoOpen?: boolean;
}) {
  const title = applied.length ? `${applied.map((a) => a.name).join(", ")} applied` : assigned ? assigned.name : "Daily routines";
  const sub = applied.length ? "Change amounts in the diary below" : assigned ? `${totalsText(assigned)} · for ${date === today ? "today" : "this day"}` : routines.length ? `${routines.length} saved · apply one to fill this day` : "Save a usual day, apply it in one tap";
  return (
    <div className="flex min-h-[56px] items-center gap-3 px-4 py-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--food)_18%,transparent)] text-food"><Icon name="calendar" size={17} strokeWidth={2.2} /></span>
      <Link href="/nutrition/routines" transitionTypes={["nav-forward"]} className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{title}</span>
        <span className="num block truncate text-[12px] text-ink-3">{sub}</span>
      </Link>
      {routines.length > 0 && (
        <Sheet title={`Apply a routine to ${date === today ? "today" : date}`} defaultOpen={autoOpen} triggerLabel="Apply a routine" triggerClassName="pressable h-9 shrink-0 rounded-full bg-tint px-3.5 text-[13px] font-semibold text-on-tint" trigger={<>{applied.length ? "Apply" : "Apply"}</>}>
          {(close) => <ApplyRoutine routines={routines} date={date} today={today} assignedId={assigned?.id ?? null} close={close} />}
        </Sheet>
      )}
    </div>
  );
}


/** The "+" in the Routines header (a client wrapper: sheets with a render function must live on the client). */
export function NewRoutineButton({ date, hasDay }: { date: string; hasDay: boolean }) {
  return (
    <Sheet title="New routine" triggerLabel="New routine" triggerClassName="pressable glass glass-pill grid size-10 place-items-center" trigger={<Icon name="plus" size={20} strokeWidth={2.2} />}>
      {() => <NewRoutine date={date} hasDay={hasDay} />}
    </Sheet>
  );
}
