"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "../icons";
import { cx } from "../kit";
import { chipCls, kcalText } from "./shared";

interface Row { id: string; name: string; brand: string | null; kind: "product" | "custom" | "recipe" | "meal" | "generic"; basis: "100g" | "100ml" | "serving"; kcal: number | null; protein: number | null; favourite: boolean; complete: boolean; barcodes: string[]; corrected: boolean; verified: boolean }
const TABS = [["all", "All"], ["favourite", "Favourites"], ["product", "Products"], ["custom", "Custom"], ["recipe", "Recipes & meals"]] as const;

/** Instant, local filter over your library by name, brand or barcode. */
export function FoodLibrary({ foods }: { foods: Row[] }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("all");
  const list = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return foods.filter((f) => (tab === "all" || (tab === "favourite" ? f.favourite : tab === "recipe" ? f.kind === "recipe" || f.kind === "meal" : f.kind === tab))
      && w.every((x) => `${f.name} ${f.brand ?? ""} ${f.barcodes.join(" ")}`.toLowerCase().includes(x)));
  }, [foods, q, tab]);
  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2 rounded-[14px] bg-[var(--fill-2)] px-3">
        <Icon name="search" size={18} className="text-ink-3" />
        <input type="search" aria-label="Filter your foods" placeholder="Name, brand or barcode" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
      </label>
      <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Food types">
        {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={chipCls(tab === k)} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <ul className="surface list overflow-hidden rounded-[var(--radius-lg)]">
        {list.length === 0 && <li className="px-4 py-3 text-[13px] text-ink-3">No foods match.</li>}
        {list.map((f) => (
          <li key={f.id}>
            <Link href={f.kind === "recipe" || f.kind === "meal" ? `/nutrition/recipes/${f.id}` : `/nutrition/foods/${f.id}`} transitionTypes={["nav-forward"]} className="hoverable flex min-h-[56px] items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-[15px] font-semibold">{f.favourite && <><Icon name="star" size={13} fill="currentColor" className="shrink-0 text-ink-3" /><span className="sr-only">Favourite: </span></>}{f.name}</span>
                <span className="block truncate text-[12px] text-ink-3">{[f.brand, f.kind === "recipe" ? "Recipe" : f.kind === "meal" ? "Saved meal" : f.kind === "custom" ? "Custom" : "Open Food Facts", f.corrected ? "corrected" : null, !f.complete ? "incomplete" : null].filter(Boolean).join(" · ")}</span>
              </span>
              <span className={cx("num text-right text-[14px] font-semibold", f.kcal === null && "text-warn")}>
                {kcalText(f.kcal)}<span className="block text-[11px] font-normal text-ink-3">kcal / {f.basis === "serving" ? "serving" : f.basis === "100ml" ? "100 ml" : "100 g"}</span>
              </span>
              <Icon name="chevronRight" size={15} strokeWidth={2.4} className="text-ink-4" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
