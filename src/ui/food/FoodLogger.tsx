"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BarcodeKind } from "@/lib/nutrition/barcode";
import { EMPTY_NUTRIENTS, NUTRIENT_KEYS, problemText, type NutrientProblem, type Nutrients } from "@/lib/nutrition/nutrients";
import type { Meal } from "@/lib/nutrition/settings";
import type { Unit } from "@/lib/nutrition/diary";
import { BarcodeScanner } from "./BarcodeScanner";
import { AmountPicker, type PickFood, type Submit } from "./AmountPicker";
import { FoodForm } from "./FoodForm";
import { SheetFooter } from "../controls";
import { Icon } from "../icons";
import { Badge, cx } from "../kit";
import { chipCls, fieldCls, gText, kcalText, MISSING_LABEL, parseNum, post, primaryBtn, secondaryBtn, unitLabel } from "./shared";

export interface Used { food: PickFood; lastQuantity: number; lastUnit: Unit; lastServingLabel: string | null; count: number }
export interface PickerData { recent: Used[]; frequent: Used[]; favourites: PickFood[]; recipes: PickFood[] }
interface Product { code: string; name: string; brand: string | null; quantity: string | null; basis: "100g" | "100ml"; nutrients: Nutrients; energyFromKj: boolean; servings: { label: string; amount: number }[]; problems: NutrientProblem[]; lastModifiedMs: number | null; stores: string | null }
interface Hit { code: string; name: string; brand: string | null; quantity: string | null }
type Amount = { quantity: number; unit: Unit; servingLabel: string | null };
/** One row of the unified local search (food-search@1). */
interface Result { kind: "personal" | "product" | "generic" | "recipe" | "meal" | "cached"; id: string; name: string; brand: string | null; food: PickFood | null; product: Product | null; usage: { count: number; last: Amount; usual: Amount & { times: number } } | null }
const KIND_LABEL: Record<Result["kind"], string> = { personal: "Mine", product: "Product", generic: "Generic", recipe: "Recipe", meal: "Meal", cached: "Open Food Facts" };

type View =
  | { v: "home" } | { v: "scan" } | { v: "quick" }
  | { v: "amount"; food: PickFood; initial?: Used | null; grams?: number | null; usual?: Amount | null }
  | { v: "product"; product: Product; stale: boolean; source: string }
  | { v: "create"; barcode?: string | null; storeItem?: string | null; reason?: string }
  | { v: "correct"; product: Product }
  | { v: "edit"; food: PickFood };

const ERR: Record<string, string> = {
  offline: "Open Food Facts could not be reached (offline or timed out).",
  rate_limited: "Too many lookups in the last minute (Open Food Facts' fair-use limit). Try again shortly.",
  unavailable: "Open Food Facts is not answering right now.",
};

/**
 * Add food to a meal in as few taps as possible: one-tap re-log of recent and frequent foods with your usual amount,
 * search (your library first, Open Food Facts on request), barcode scan, quick calories, or a new food from the label.
 */
export function FoodLogger({ date, today, meal, meals, picker, close, startWith, submit, submitLabel }: {
  date: string; today: string; meal: string; meals: Meal[]; picker: PickerData; close: () => void; startWith?: "scan" | "quick";
  /** Send chosen foods somewhere other than the diary (e.g. a routine); quick calories are then not offered. */
  submit?: Submit; submitLabel?: string;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>({ v: startWith ?? "home" });
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ids: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Back to the list (the sheet stays open for the next food), with an Undo for what was just added. */
  const done = (msg = "Added", ids: string[] = []) => {
    setToast({ msg, ids }); router.refresh(); setView({ v: "home" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), ids.length ? 6000 : 1800);
  };
  const undo = async () => {
    if (!toast?.ids.length) return;
    const r = await post("/api/food/diary", { action: "delete", ids: toast.ids });
    setToast(r.ok ? { msg: "Removed again", ids: [] } : null); router.refresh();
    if (!r.ok) setError(r.error);
  };
  const idsOf = (d: Record<string, unknown>) => (typeof d.id === "string" ? [d.id] : Array.isArray(d.ids) ? (d.ids as string[]) : []);

  const openFood = async (id: string) => {
    const r = await post<{ food: PickFood }>("/api/food/foods", { action: "get", id });
    if (r.ok) setView({ v: "amount", food: r.data.food }); else setError(r.error);
  };

  const lookup = async (code: string, kind?: BarcodeKind, force = false) => {
    setBusy(true); setError(null);
    const r = await post<Record<string, unknown>>("/api/food/lookup", { code, hint: kind, force });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    const o = r.data as { status: string; food?: PickFood; grams?: number | null; product?: Product; stale?: boolean; source?: string; error?: string; barcode?: { code: string; item: string | null } };
    if (o.status === "library") setView({ v: "amount", food: o.food!, grams: o.grams ?? null });
    else if (o.status === "product") setView({ v: "product", product: o.product!, stale: Boolean(o.stale), source: o.source ?? "provider" });
    else if (o.status === "not_found") setView({ v: "create", barcode: o.barcode!.code, reason: `Barcode ${o.barcode!.code} is not in Open Food Facts${o.source === "cache" ? " (checked in the last day)" : ""}. Enter it from the packaging once; next time it is recognised instantly.` });
    else if (o.status === "store_item") setView({ v: "create", storeItem: o.barcode!.item, reason: "This is a shop's own label (weighed at the counter or butcher). Its number means something only in that shop, so it is not looked up anywhere. Link it to a food once." });
    else if (o.status === "invalid") setError("Not a valid retail barcode.");
    else setError(`${ERR[o.error ?? "unavailable"]} You can enter the product from the packaging instead.`);
  };

  const quickLog = async (u: Used) => {
    if (submit) {
      const s = await submit(u.food.id, { quantity: u.lastQuantity, unit: u.lastUnit, servingLabel: u.lastServingLabel }, meal);
      if (s.ok) done(`Added ${u.food.name}`); else setError(s.error);
      return;
    }
    const r = await post("/api/food/diary", { action: "log", date, meal, foodId: u.food.id, amount: { quantity: u.lastQuantity, unit: u.lastUnit, servingLabel: u.lastServingLabel } });
    if (r.ok) done(`Added ${u.food.name}`, idsOf(r.data)); else setError(r.error);
  };

  const saveAndOpen = async (p: Product, logAfter = true) => {
    setBusy(true);
    const r = await post<{ id: string }>("/api/food/foods", { action: "saveProduct", code: p.code });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    const food: PickFood = { id: r.data.id, name: p.name, brand: p.brand, kind: "product", basis: p.basis, nutrients: p.nutrients, servings: p.servings, favourite: false, complete: p.nutrients.kcal !== null && p.nutrients.protein !== null && p.nutrients.carbs !== null && p.nutrients.fat !== null };
    if (logAfter) setView({ v: "amount", food }); else done("Saved to your foods");
  };

  return (
    <div className="flex min-h-[50dvh] flex-col gap-4">
      {toast && (
        <div role="status" className="flex items-center gap-2 rounded-full bg-[var(--fill-2)] py-1 pl-3 pr-1 text-[13px] font-semibold">
          <Icon name="check" size={16} strokeWidth={2.6} className="text-ok" /><span className="min-w-0 flex-1 truncate py-1">{toast.msg}</span>
          {toast.ids.length > 0 && <button type="button" onClick={undo} className="pressable h-9 rounded-full bg-tint px-3.5 text-[13px] font-semibold text-on-tint">Undo</button>}
        </div>
      )}
      {error && view.v !== "create" && <p role="alert" className="text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{error}</p>}

      {view.v === "home" && <Home hideQuick={Boolean(submit)} date={date} today={today} meal={meal} meals={meals} picker={picker} onScan={() => { setError(null); setView({ v: "scan" }); }} onQuick={() => setView({ v: "quick" })}
        onCreate={() => setView({ v: "create" })} onPick={(f, u, usual) => setView({ v: "amount", food: f, initial: u ?? null, usual: usual ?? null })} onQuickLog={quickLog} onLookup={lookup} onProduct={(p) => setView({ v: "product", product: p, stale: false, source: "cache" })} busy={busy} />}

      {view.v === "scan" && (
        <>
          <BarcodeScanner busy={busy} onCode={(c, k) => void lookup(c, k)} />
          <button type="button" onClick={() => setView({ v: "home" })} className={secondaryBtn}>Back</button>
        </>
      )}

      {view.v === "amount" && <AmountPicker food={view.food} date={date} today={today} meal={meal} meals={meals} grams={view.grams}
        initial={view.initial ? { quantity: view.initial.lastQuantity, unit: view.initial.lastUnit, servingLabel: view.initial.lastServingLabel } : null}
        usual={view.usual ?? null} submit={submit} submitLabel={submitLabel} onLogged={(ids) => done(`Added ${view.food.name}`, ids)} onBack={() => setView({ v: "home" })}
        onCopied={(id) => { router.refresh(); void openFood(id); }}
        onEdit={view.food.kind === "product" || view.food.kind === "custom" ? () => setView({ v: "edit", food: view.food }) : undefined} />}

      {view.v === "product" && <ProductCard p={view.product} stale={view.stale} busy={busy} onLog={() => saveAndOpen(view.product)} onSave={() => saveAndOpen(view.product, false)}
        onCorrect={() => setView({ v: "correct", product: view.product })} onBack={() => setView({ v: "home" })} onRetry={() => lookup(view.product.code, undefined, true)} />}

      {view.v === "create" && (
        <>
          {view.reason && <p className="rounded-[14px] bg-[var(--fill)] p-3 text-[13px] leading-snug text-ink-2">{view.reason}</p>}
          <FoodForm mode={{ kind: "create", barcode: view.barcode, storeItem: view.storeItem }} onCancel={() => setView({ v: "home" })}
            onSaved={(id) => { router.refresh(); void openFood(id); }} />
        </>
      )}
      {view.v === "correct" && <FoodForm mode={{ kind: "correct", code: view.product.code }} initial={view.product} onCancel={() => setView({ v: "product", product: view.product, stale: false, source: "cache" })}
        onSaved={(id) => void openFood(id)} />}
      {view.v === "edit" && <FoodForm mode={{ kind: "edit", id: view.food.id }} initial={view.food} onCancel={() => setView({ v: "amount", food: view.food })} onSaved={() => { router.refresh(); setView({ v: "home" }); setToast({ msg: "Food updated. Earlier diary entries keep their values.", ids: [] }); }} />}

      {view.v === "quick" && <QuickAdd date={date} meal={meal} meals={meals} onDone={() => done("Added")} onBack={() => setView({ v: "home" })} />}
      {view.v === "home" && <button type="button" onClick={close} className={cx(secondaryBtn, "mt-auto")}>Done</button>}
    </div>
  );
}

function Home({ hideQuick, date, today, meal, meals, picker, onScan, onQuick, onCreate, onPick, onQuickLog, onLookup, onProduct, busy }: {
  hideQuick?: boolean; date: string; today: string; meal: string; meals: Meal[]; picker: PickerData; busy: boolean;
  onScan: () => void; onQuick: () => void; onCreate: () => void; onPick: (f: PickFood, u?: Used, usual?: Amount) => void; onQuickLog: (u: Used) => void; onLookup: (code: string) => void; onProduct: (p: Product) => void;
}) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"recent" | "frequent" | "favourites" | "recipes">(picker.recent.length ? "recent" : picker.favourites.length ? "favourites" : "recent");
  const [res, setRes] = useState<{ results: Result[]; remote: { status: string; hits?: Hit[]; error?: string } | null } | null>(null);
  const [pending, start] = useTransition();
  const seq = useRef(0);
  useEffect(() => {
    const s = q.trim();
    if (!s) { setRes(null); return; }
    if (/^\d{8,14}$/.test(s)) return; // a barcode: looked up on Enter
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const r = await post<typeof res>("/api/food/search", { q: s });
      if (n === seq.current && r.ok) setRes(r.data);
    }, 180);
    return () => clearTimeout(t);
  }, [q]);
  const remote = () => start(async () => {
    const r = await post<typeof res>("/api/food/search", { q: q.trim(), remote: true });
    if (r.ok) setRes(r.data); else setRes((x) => ({ results: x?.results ?? [], remote: { status: "error", error: r.error } }));
  });
  const mealName = meals.find((m) => m.id === meal)?.name ?? meal;
  const lists = { recent: picker.recent, frequent: picker.frequent, favourites: picker.favourites.map((f) => ({ food: f })), recipes: picker.recipes.map((f) => ({ food: f })) };
  const list = lists[tab] as ({ food: PickFood } & Partial<Used>)[];

  return (
    <>
      {date !== today && <p className="-mt-2 text-[13px] text-ink-3">To {mealName}{date !== today ? ` · ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(Date.parse(`${date}T12:00:00Z`))}` : ""}</p>}
      <div className="flex gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-[14px] bg-[var(--fill-2)] px-3">
          <Icon name="search" size={18} className="shrink-0 text-ink-3" />
          <input type="search" aria-label="Search foods" placeholder="Search foods or type a barcode" value={q} enterKeyHint="search" autoComplete="off"
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { const s = q.trim(); if (/^\d{8,14}$/.test(s)) onLookup(s); else if (s) remote(); } }}
            className="h-12 min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
        </label>
        <button type="button" onClick={onScan} aria-label="Scan a barcode" className="pressable grid size-12 shrink-0 place-items-center rounded-full bg-tint text-on-tint"><Icon name="scan" size={22} strokeWidth={2} /></button>
      </div>

      {res ? (
        <div className="flex flex-col gap-3">
          {res.results.length > 0 && <Results items={res.results} onPick={onPick} onQuickLog={onQuickLog} onProduct={onProduct} />}
          {res.remote?.status === "ok" && (
            <ListBox title={`Open Food Facts · ${res.remote.hits!.length} results`}>
              {res.remote.hits!.length === 0 && <p className="px-4 py-3 text-[13px] text-ink-3">No matches. Try other words, scan the barcode, or create the food.</p>}
              {res.remote.hits!.map((h) => <ResultRow key={h.code} title={h.name} sub={[h.brand, h.quantity].filter(Boolean).join(" · ")} onClick={() => onLookup(h.code)} />)}
            </ListBox>
          )}
          {res.remote?.status === "error" && <p role="alert" className="text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{ERR[res.remote.error ?? ""] ?? res.remote.error}</p>}
          {res.results.length === 0 && !res.remote && <p className="text-[13px] text-ink-3">No local match for “{q.trim()}”. Try other words, or search Open Food Facts.</p>}
          {!res.remote && <button type="button" disabled={pending || busy} onClick={remote} className={secondaryBtn}>{pending ? "Searching Open Food Facts…" : "Search Open Food Facts"}</button>}
          <p className="text-[11px] text-ink-3">Only the words you search for are sent to Open Food Facts.</p>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            {!hideQuick && <button type="button" onClick={onQuick} className={cx(secondaryBtn, "flex-1")}><Icon name="flame" size={16} />Quick calories</button>}
            <button type="button" onClick={onCreate} className={cx(secondaryBtn, "flex-1")}><Icon name="plus" size={16} strokeWidth={2.2} />New food</button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Food lists">
            {(["recent", "frequent", "favourites", "recipes"] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} type="button" className={chipCls(tab === k)} onClick={() => setTab(k)}>
                {k === "recent" ? "Recent" : k === "frequent" ? "Frequent" : k === "favourites" ? "Favourites" : "Recipes & meals"}
              </button>
            ))}
          </div>
          {list.length ? <FoodList items={list} onPick={onPick} onQuickLog={tab === "recent" || tab === "frequent" ? onQuickLog : undefined} />
            : <p className="px-1 text-[13px] text-ink-3">{tab === "favourites" ? "Tap the star on a food to keep it here." : tab === "recipes" ? "Create recipes and saved meals under Foods." : "Foods you log appear here, with the amount you used last time."}</p>}
        </>
      )}
    </>
  );
}

/** Unified local results: one ranked list, each row labelled with what it is; a one-tap add with your usual amount. */
function Results({ items, onPick, onQuickLog, onProduct }: { items: Result[]; onPick: (f: PickFood, u?: Used, usual?: Amount) => void; onQuickLog: (u: Used) => void; onProduct: (p: Product) => void }) {
  return (
    <ListBox>
      {items.map((x) => {
        const f = x.food, p = x.product;
        const per = f ? (f.basis === "serving" ? "serving" : `100 ${f.basis === "100ml" ? "ml" : "g"}`) : p ? `100 ${p.basis === "100ml" ? "ml" : "g"}` : "";
        const kcal = f ? f.nutrients.kcal : p ? p.nutrients.kcal : null;
        const u = x.usage;
        const usualText = u ? unitLabel(u.usual.unit, u.usual.quantity, u.usual.servingLabel) : null;
        const usual: Used | null = f && u ? { food: f, lastQuantity: u.usual.quantity, lastUnit: u.usual.unit, lastServingLabel: u.usual.servingLabel, count: u.count } : null;
        const last: Used | undefined = f && u ? { food: f, lastQuantity: u.last.quantity, lastUnit: u.last.unit, lastServingLabel: u.last.servingLabel, count: u.count } : undefined;
        return (
          <ResultRow key={`${x.kind}:${x.id}`} title={x.name} badge={KIND_LABEL[x.kind]}
            sub={[x.brand, usualText ? `usual ${usualText}` : `${kcalText(kcal)} kcal / ${per}`].filter(Boolean).join(" · ")}
            onClick={() => { if (f) onPick(f, last, u?.usual); else if (p) onProduct(p); }}
            trailing={usual && f?.kind !== "meal" ? (
              <button type="button" aria-label={`Add ${x.name}, ${usualText}`} onClick={() => onQuickLog(usual)} className="pressable mr-2 grid size-11 shrink-0 place-items-center rounded-full bg-[var(--fill-2)]">
                <Icon name="plus" size={20} strokeWidth={2.4} />
              </button>
            ) : undefined} />
        );
      })}
    </ListBox>
  );
}

function ListBox({ title, children }: { title?: string; children: React.ReactNode }) {
  return <div>{title && <div className="mb-1 px-1 text-[12px] font-semibold text-ink-3">{title}</div>}<div className="list overflow-hidden rounded-[18px] bg-[var(--fill)]">{children}</div></div>;
}
function ResultRow({ title, sub, onClick, trailing, badge }: { title: string; sub?: string; onClick: () => void; trailing?: React.ReactNode; badge?: string }) {
  return (
    <div className="flex min-h-[56px] items-center">
      <button type="button" onClick={onClick} className="hoverable flex min-w-0 flex-1 flex-col items-start px-4 py-2 text-left">
        <span className="flex w-full min-w-0 items-center gap-2"><span className="min-w-0 truncate text-[15px] font-semibold">{title}</span>{badge && <span className="shrink-0"><Badge>{badge}</Badge></span>}</span>
        {sub && <span className="w-full truncate text-[12px] text-ink-3">{sub}</span>}
      </button>
      {trailing}
    </div>
  );
}
function FoodList({ title, items, onPick, onQuickLog }: { title?: string; items: ({ food: PickFood } & Partial<Used>)[]; onPick: (f: PickFood, u?: Used) => void; onQuickLog?: (u: Used) => void }) {
  return (
    <ListBox title={title}>
      {items.map((u) => {
        const f = u.food;
        const per = f.basis === "serving" ? "serving" : `100 ${f.basis === "100ml" ? "ml" : "g"}`;
        const used = u.lastQuantity !== undefined ? (u as Used) : null;
        return (
          <ResultRow key={f.id} title={f.name} onClick={() => onPick(f, used ?? undefined)}
            sub={[f.brand, used ? `last ${unitLabel(used.lastUnit, used.lastQuantity, used.lastServingLabel)}` : `${kcalText(f.nutrients.kcal)} kcal / ${per}`, f.kind === "recipe" ? "recipe" : f.kind === "meal" ? "meal" : null].filter(Boolean).join(" · ")}
            trailing={onQuickLog && used ? (
              <button type="button" aria-label={`Add ${f.name}, ${unitLabel(used.lastUnit, used.lastQuantity, used.lastServingLabel)}`} onClick={() => onQuickLog(used)} className="pressable mr-2 grid size-11 shrink-0 place-items-center rounded-full bg-[var(--fill-2)]">
                <Icon name="plus" size={20} strokeWidth={2.4} />
              </button>
            ) : undefined} />
        );
      })}
    </ListBox>
  );
}

function ProductCard({ p, stale, busy, onLog, onSave, onCorrect, onBack, onRetry }: { p: Product; stale: boolean; busy: boolean; onLog: () => void; onSave: () => void; onCorrect: () => void; onBack: () => void; onRetry: () => void }) {
  const u = p.basis === "100ml" ? "ml" : "g";
  const missing = NUTRIENT_KEYS.filter((k) => p.nutrients[k] === null);
  const core = ["kcal", "protein", "carbs", "fat"].every((k) => p.nutrients[k as keyof Nutrients] !== null);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="text-[18px] font-bold leading-tight">{p.name}</div>
        <div className="mt-0.5 text-[13px] text-ink-3">{[p.brand, p.quantity, `barcode ${p.code}`].filter(Boolean).join(" · ")}</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {core ? <Badge tone="ok">Calories and macros</Badge> : <Badge tone="warn">Incomplete</Badge>}
          {p.energyFromKj && <Badge>kcal from kJ</Badge>}
          {stale && <Badge tone="warn">offline copy</Badge>}
        </div>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-[18px] bg-[var(--fill)] p-3 text-[14px]">
        <dt className="col-span-2 text-[12px] font-semibold text-ink-3">Per 100 {u}</dt>
        {NUTRIENT_KEYS.map((k) => (
          <div key={k} className="contents">
            <dt className={cx(k === "satFat" || k === "sugars" ? "pl-3 text-ink-2" : "font-medium")}>{k === "kcal" ? "Energy" : k === "satFat" ? "of which saturated" : k === "sugars" ? "of which sugars" : MISSING_LABEL[k]![0]!.toUpperCase() + MISSING_LABEL[k]!.slice(1)}</dt>
            <dd className={cx("num text-right font-semibold", p.nutrients[k] === null && "text-ink-4")}>{p.nutrients[k] === null ? "not given" : k === "kcal" ? `${kcalText(p.nutrients[k])} kcal` : `${gText(p.nutrients[k], k === "salt" ? 2 : 1)} g`}</dd>
          </div>
        ))}
        {p.servings[0] && <><dt className="pt-1 text-ink-2">Serving</dt><dd className="num pt-1 text-right">{p.servings[0].label}</dd></>}
      </dl>
      {missing.length > 0 && <p className="text-[12px] text-ink-3">Not on record: {missing.map((k) => MISSING_LABEL[k]).join(", ")}. They stay unknown (not 0). You can add them from the packaging.</p>}
      {p.problems.length > 0 && <ul className="rounded-[14px] bg-[color-mix(in_oklab,var(--warn)_12%,transparent)] p-3 text-[13px]">{p.problems.map((x, i) => <li key={i}>{problemText(x)}</li>)}</ul>}
      <p className="text-[11px] leading-snug text-ink-3">From <span className="font-semibold">Open Food Facts</span> (openfoodfacts.org), a public database under the Open Database Licence, entered by volunteers. Check it against the packaging.{p.lastModifiedMs ? ` Updated ${new Date(p.lastModifiedMs).toISOString().slice(0, 10)}.` : ""}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onBack} className={secondaryBtn}>Back</button>
        <button type="button" onClick={onCorrect} className={secondaryBtn}><Icon name="edit" size={16} />Correct</button>
        <button type="button" onClick={onSave} disabled={busy} className={secondaryBtn}>Save</button>
        {stale && <button type="button" onClick={onRetry} className={secondaryBtn}>Retry online</button>}
      </div>
      <button type="button" disabled={busy || p.nutrients.kcal === null} onClick={onLog} className={primaryBtn}>{busy ? "Saving…" : p.nutrients.kcal === null ? "Add calories first (Correct)" : "Choose amount"}</button>
    </div>
  );
}

function QuickAdd({ date, meal, meals, onDone, onBack }: { date: string; meal: string; meals: Meal[]; onDone: () => void; onBack: () => void }) {
  const [v, setV] = useState({ name: "", kcal: "", protein: "", carbs: "", fat: "" });
  const [mealId, setMealId] = useState(meal);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const n = (s: string) => parseNum(s);
  const kcal = n(v.kcal);
  const bad = [v.kcal, v.protein, v.carbs, v.fat].some((s) => Number.isNaN(n(s)));
  const save = () => start(async () => {
    const values = { ...EMPTY_NUTRIENTS, kcal, protein: n(v.protein), carbs: n(v.carbs), fat: n(v.fat) };
    const r = await post("/api/food/diary", { action: "quick", date, meal: mealId, name: v.name.trim() || null, values });
    if (r.ok) onDone(); else setErr(r.error);
  });
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (kcal && !bad) save(); }}>
      <p className="text-[13px] text-ink-3">For a meal out or anything without a label. Only calories are required; macros you leave empty stay unknown.</p>
      <input aria-label="Description (optional)" placeholder="Description (optional)" maxLength={60} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={fieldCls.replace("num ", "")} />
      <div className="grid grid-cols-2 gap-2">
        {([["kcal", "Calories (kcal)"], ["protein", "Protein (g)"], ["carbs", "Carbs (g)"], ["fat", "Fat (g)"]] as const).map(([k, l]) => (
          <label key={k} className="grid gap-1 text-[12px] font-semibold text-ink-3">{l}
            <input inputMode="decimal" aria-label={l} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder="—" className={cx(fieldCls, Number.isNaN(n(v[k])) && "shadow-[0_0_0_2px_var(--danger)]")} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Meal">
        {meals.map((m) => <button key={m.id} type="button" className={chipCls(mealId === m.id)} aria-pressed={mealId === m.id} onClick={() => setMealId(m.id)}>{m.name}</button>)}
      </div>
      {err && <p role="alert" className="text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{err}</p>}
      <SheetFooter><div className="flex gap-2">
        <button type="button" onClick={onBack} className={secondaryBtn}>Back</button>
        <button type="submit" disabled={!kcal || bad || pending} className={cx(primaryBtn, "flex-1")}>{pending ? "Adding…" : "Add"}</button>
      </div></SheetFooter>
    </form>
  );
}
