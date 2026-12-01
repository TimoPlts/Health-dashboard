"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { computeRecipe, type Basis, type Unit } from "@/lib/nutrition/diary";
import type { Nutrients } from "@/lib/nutrition/nutrients";
import { Sheet } from "../controls";
import { Icon } from "../icons";
import { cx } from "../kit";
import { BarcodeScanner } from "./BarcodeScanner";
import { chipCls, fieldCls, gText, kcalText, parseNum, post, primaryBtn, secondaryBtn } from "./shared";

export interface IngredientFood { id: string; name: string; brand: string | null; basis: Basis; nutrients: Nutrients; servings: { label: string; amount: number }[] }
export interface RecipeItemInit { food: IngredientFood; quantity: number; unit: Unit; servingLabel: string | null }
interface Item { key: number; food: IngredientFood; qty: string; unit: Unit; servingLabel: string | null }

/**
 * Recipes and saved meals. A recipe is one dish: ingredient weights as weighed (raw / as sold), the finished weight if
 * you weigh it, and the number of servings. A saved meal is a set of foods you usually eat together; logging it adds
 * each food separately. Values are recomputed live from the ingredients (recipe@1).
 */
export function RecipeEditor({ id, kind: initialKind, name: initialName, note: initialNote, cookedGrams, servings: initialServings, items: initialItems }: {
  id: string | null; kind: "recipe" | "meal"; name: string; note: string | null; cookedGrams: number | null; servings: number; items: RecipeItemInit[];
}) {
  const router = useRouter();
  const keyRef = useRef(1000);
  const [kind, setKind] = useState(initialKind);
  const [name, setName] = useState(initialName);
  const [note, setNote] = useState(initialNote ?? "");
  const [cooked, setCooked] = useState(cookedGrams ? String(cookedGrams) : "");
  const [servings, setServings] = useState(String(initialServings));
  const [items, setItems] = useState<Item[]>(initialItems.map((i, k) => ({ key: k, food: i.food, qty: String(i.quantity), unit: i.unit, servingLabel: i.servingLabel })));
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const parsed = items.map((i) => {
    const q = parseNum(i.qty);
    const s = i.food.servings.find((x) => x.label === i.servingLabel) ?? i.food.servings[0];
    return { name: i.food.name, basis: i.food.basis, per: i.food.nutrients, quantity: q && !Number.isNaN(q) ? q : 0, unit: i.unit, servingAmount: i.unit === "serving" && i.food.basis !== "serving" ? s?.amount ?? null : null };
  });
  const cg = parseNum(cooked), sv = parseNum(servings);
  const res = computeRecipe(parsed, { cookedGrams: kind === "recipe" && cg && !Number.isNaN(cg) ? cg : null, servings: kind === "recipe" && sv && sv >= 1 ? sv : 1 });
  const valid = name.trim() && items.length > 0 && parsed.every((p) => p.quantity > 0) && (kind === "meal" || (sv !== null && !Number.isNaN(sv) && sv >= 1)) && !Number.isNaN(cg);

  const add = (f: IngredientFood) => setItems((x) => [...x, { key: keyRef.current++, food: f, qty: f.basis === "serving" || f.servings.length ? "1" : "100", unit: f.basis === "serving" || f.servings.length ? "serving" : f.basis === "100ml" ? "ml" : "g", servingLabel: f.servings[0]?.label ?? null }]);
  const save = () => start(async () => {
    setErr(null);
    const recipe = { kind, name: name.trim(), note: note.trim() || null, cookedGrams: kind === "recipe" ? cg : null, servings: kind === "recipe" ? sv : 1, items: items.map((i) => ({ foodId: i.food.id, amount: { quantity: parseNum(i.qty), unit: i.unit, servingLabel: i.unit === "serving" ? i.servingLabel : null } })) };
    const r = await post<{ id: string }>("/api/food/recipes", id ? { action: "update", id, recipe } : { action: "create", recipe });
    if (!r.ok) { setErr(r.error); return; }
    router.push(`/nutrition/recipes/${r.data.id}?saved=1`);
    router.refresh();
  });
  const other = (action: "duplicate" | "delete") => start(async () => {
    if (action === "delete" && !confirm("Delete this recipe? Diary entries keep their logged values.")) return;
    const r = await post<{ id?: string }>("/api/food/recipes", { action, id });
    if (!r.ok) { setErr(r.error); return; }
    router.push(action === "duplicate" ? `/nutrition/recipes/${r.data.id}` : "/nutrition/foods");
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1.5" role="group" aria-label="Type">
        <button type="button" className={chipCls(kind === "recipe")} aria-pressed={kind === "recipe"} onClick={() => setKind("recipe")}>Recipe (one dish)</button>
        <button type="button" className={chipCls(kind === "meal")} aria-pressed={kind === "meal"} onClick={() => setKind("meal")}>Saved meal (separate foods)</button>
      </div>
      <input aria-label="Name" maxLength={80} placeholder={kind === "recipe" ? "e.g. Protein pancakes" : "e.g. Usual breakfast"} value={name} onChange={(e) => setName(e.target.value)} className={fieldCls.replace("num ", "")} />

      <section aria-label="Ingredients" className="surface overflow-hidden rounded-[var(--radius-lg)]">
        <div className="flex items-center justify-between px-4 pt-3 pb-1">
          <h2 className="text-[16px] font-bold">{kind === "recipe" ? "Ingredients" : "Foods"}</h2>
          <span className="num text-[12px] text-ink-3">{items.length} · {Math.round(res.ingredientGrams)} g{res.ingredientMl ? ` + ${Math.round(res.ingredientMl)} ml` : ""}</span>
        </div>
        {kind === "recipe" && <p className="px-4 pb-2 text-[12px] text-ink-3">Weigh each ingredient as its label describes it (usually raw or dry).</p>}
        <ul className="list">
          {items.map((i, idx) => {
            const p = parsed[idx]!;
            const n = p.quantity ? computeRecipe([p], { cookedGrams: null, servings: 1 }).total : null;
            return (
              <li key={i.key} className="flex flex-col gap-2 px-4 py-2.5">
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{i.food.name}</span><span className="num block text-[12px] text-ink-3">{n ? `${kcalText(n.kcal)} kcal · P ${gText(n.protein)} · C ${gText(n.carbs)} · F ${gText(n.fat)}` : "—"}</span></span>
                  <button type="button" aria-label={`Remove ${i.food.name}`} onClick={() => setItems((x) => x.filter((y) => y.key !== i.key))} className="pressable grid size-9 place-items-center rounded-full text-ink-3"><Icon name="close" size={16} /></button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input inputMode="decimal" aria-label={`Amount of ${i.food.name}`} value={i.qty} onChange={(e) => setItems((x) => x.map((y) => (y.key === i.key ? { ...y, qty: e.target.value } : y)))} className={cx(fieldCls, "h-10 w-24 text-right")} />
                  {i.food.basis !== "serving" && <button type="button" className={chipCls(i.unit !== "serving")} onClick={() => setItems((x) => x.map((y) => (y.key === i.key ? { ...y, unit: i.food.basis === "100ml" ? "ml" : "g" } : y)))}>{i.food.basis === "100ml" ? "ml" : "g"}</button>}
                  {(i.food.basis === "serving" ? [{ label: "serving", amount: 0 }] : i.food.servings).map((s) => (
                    <button key={s.label} type="button" className={chipCls(i.unit === "serving" && (i.food.basis === "serving" || i.servingLabel === s.label))} onClick={() => setItems((x) => x.map((y) => (y.key === i.key ? { ...y, unit: "serving", servingLabel: i.food.basis === "serving" ? null : s.label } : y)))}>{s.label}</button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="px-3 pb-3 pt-1"><IngredientPicker onAdd={add} /></div>
      </section>

      {kind === "recipe" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-[12px] font-semibold text-ink-3">Finished weight (g, optional)<input inputMode="decimal" aria-label="Finished weight after cooking in grams" placeholder="weigh after cooking" value={cooked} onChange={(e) => setCooked(e.target.value)} className={fieldCls} /></label>
          <label className="grid gap-1 text-[12px] font-semibold text-ink-3">Servings<input inputMode="decimal" aria-label="Number of servings" value={servings} onChange={(e) => setServings(e.target.value)} className={fieldCls} /></label>
        </div>
      )}

      <div className="surface rounded-[var(--radius-lg)] p-4" aria-label="Recipe nutrition">
        <div className="grid grid-cols-3 gap-3 text-center">
          <Cell k="Whole recipe" v={res.total.kcal} sub={`P ${gText(res.total.protein)} · C ${gText(res.total.carbs)} · F ${gText(res.total.fat)}`} />
          <Cell k={kind === "recipe" ? "Per serving" : "—"} v={kind === "recipe" ? res.perServing.kcal : null} sub={kind === "recipe" ? `P ${gText(res.perServing.protein)} · C ${gText(res.perServing.carbs)} · F ${gText(res.perServing.fat)}` : ""} />
          <Cell k="Per 100 g cooked" v={res.per100g?.kcal ?? null} sub={res.per100g ? `P ${gText(res.per100g.protein)} · C ${gText(res.per100g.carbs)} · F ${gText(res.per100g.fat)}` : kind === "recipe" ? "enter finished weight" : ""} />
        </div>
        {res.incomplete.length > 0 && items.length > 0 && <p className="mt-2 text-[12px] text-warn">Unknown for this recipe (an ingredient lacks it): {res.incomplete.join(", ")}.</p>}
        {kind === "recipe" && <p className="mt-2 text-[11px] leading-snug text-ink-3">Cooking is assumed to change only water, not calories or macros (no retention factors are applied). With the finished weight you can log the dish by weight; otherwise by serving.</p>}
      </div>

      <input aria-label="Note (optional)" maxLength={500} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls.replace("num ", "")} />
      {err && <p role="alert" className="text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{err}</p>}
      <button type="button" disabled={!valid || pending} onClick={save} className={primaryBtn}>{pending ? "Saving…" : id ? "Save changes" : "Create"}</button>
      {id && (
        <div className="flex gap-2">
          <button type="button" disabled={pending} onClick={() => other("duplicate")} className={cx(secondaryBtn, "flex-1")}><Icon name="copy" size={16} />Duplicate</button>
          <button type="button" disabled={pending} onClick={() => other("delete")} className={cx(secondaryBtn, "flex-1 text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]")}><Icon name="trash" size={16} />Delete</button>
        </div>
      )}
    </div>
  );
}

function Cell({ k, v, sub }: { k: string; v: number | null; sub: string }) {
  return <div className="min-w-0"><div className="text-[11px] font-semibold text-ink-3">{k}</div><div className={cx("num text-[19px] font-bold", v === null && "text-ink-4")}>{kcalText(v)}</div><div className="text-[10.5px] text-ink-3">{v !== null ? "kcal" : ""}</div><div className="num truncate text-[10.5px] text-ink-3">{v !== null ? sub : ""}</div></div>;
}

/** Find an ingredient in your library (or scan one). */
function IngredientPicker({ onAdd }: { onAdd: (f: IngredientFood) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<IngredientFood[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const s = q.trim();
    if (!s) { setHits([]); return; }
    const t = setTimeout(async () => { const r = await post<{ results: { kind: string; food: IngredientFood | null }[] }>("/api/food/search", { q: s }); if (r.ok) setHits(r.data.results.flatMap((x) => (x.food && x.kind !== "meal" ? [x.food] : []))); }, 180);
    return () => clearTimeout(t);
  }, [q]);
  const fromCode = async (code: string, close: () => void) => {
    const r = await post<{ status: string; food?: IngredientFood; product?: { code: string } }>("/api/food/lookup", { code });
    if (r.ok && r.data.status === "library") { onAdd(r.data.food!); close(); return; }
    if (r.ok && r.data.status === "product") {
      const s = await post<{ id: string }>("/api/food/foods", { action: "saveProduct", code: r.data.product!.code });
      if (s.ok) { const g = await post<{ food: IngredientFood }>("/api/food/foods", { action: "get", id: s.data.id }); if (g.ok) { onAdd(g.data.food); close(); return; } }
    }
    setMsg("Not found. Create the food from its packaging first (Foods → Food), then add it here.");
    close();
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-[14px] bg-[var(--fill-2)] px-3">
          <Icon name="search" size={17} className="text-ink-3" />
          <input type="search" aria-label="Add an ingredient from your foods" placeholder="Add from your foods" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
        </label>
        <Sheet title="Scan an ingredient" triggerLabel="Scan an ingredient" triggerClassName="grid size-11 place-items-center rounded-full bg-[var(--fill-2)]" trigger={<Icon name="scan" size={19} />} dragToDismiss={false}>
          {(close) => <BarcodeScanner onCode={(c) => void fromCode(c, close)} />}
        </Sheet>
      </div>
      {hits.length > 0 && (
        <ul className="list overflow-hidden rounded-[14px] bg-[var(--fill)]">
          {hits.slice(0, 8).map((f) => (
            <li key={f.id}><button type="button" onClick={() => { onAdd(f); setQ(""); }} className="hoverable flex w-full items-center justify-between gap-2 px-3 py-2 text-left">
              <span className="min-w-0"><span className="block truncate text-[14px] font-semibold">{f.name}</span><span className="block truncate text-[12px] text-ink-3">{[f.brand, `${kcalText(f.nutrients.kcal)} kcal / ${f.basis === "serving" ? "serving" : f.basis === "100ml" ? "100 ml" : "100 g"}`].filter(Boolean).join(" · ")}</span></span>
              <Icon name="plus" size={18} strokeWidth={2.2} />
            </button></li>
          ))}
        </ul>
      )}
      {msg && <p role="status" className="text-[12px] text-ink-3">{msg}</p>}
    </div>
  );
}
