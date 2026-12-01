"use client";

import { useState } from "react";
import { Icon } from "../icons";
import { gText, kcalText, post } from "./shared";

export interface GenericRow { id: string; name: string; category: string; kcal: number | null; protein: number | null; favourite: boolean }

const CATEGORY: Record<string, string> = {
  poultry: "Poultry", meat: "Meat", deli: "Sliced meats", fish: "Fish", seafood: "Seafood", egg: "Eggs", dairy: "Milk and dairy", cheese: "Cheese",
  grain: "Rice, pasta and grains", bread: "Bread and crackers", cereal: "Breakfast cereals", potato: "Potatoes", legume: "Legumes", plant: "Plant-based protein",
  vegetable: "Vegetables", fruit: "Fruit", nut: "Nuts and seeds", fat: "Oils and fats", cooking: "Cooking and condiments", drink: "Drinks",
};

/**
 * The built-in generic foods (reference-foods@1), grouped and collapsed so the page stays short. Star one to keep it
 * in Favourites when adding food; every generic food is also found by search.
 */
export function GenericFoods({ rows }: { rows: GenericRow[] }) {
  const [fav, setFav] = useState(() => new Set(rows.filter((r) => r.favourite).map((r) => r.id)));
  const toggle = async (id: string) => {
    const on = !fav.has(id);
    const r = await post("/api/food/foods", { action: "favourite", id, favourite: on });
    if (r.ok) setFav((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  };
  const groups = Object.keys(CATEGORY).map((c) => [c, rows.filter((r) => r.category === c)] as const).filter(([, list]) => list.length);
  return (
    <div className="surface overflow-hidden rounded-[var(--radius-lg)]">
      {groups.map(([c, list]) => (
        <details key={c} className="group border-b border-hairline last:border-b-0">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 px-4 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
            <span className="flex-1">{CATEGORY[c]}</span><span className="num text-[13px] font-normal text-ink-3">{list.length}</span>
            <Icon name="chevronRight" size={14} strokeWidth={2.4} className="text-ink-4 transition-transform group-open:rotate-90" />
          </summary>
          <ul className="list">
            {list.map((r) => (
              <li key={r.id} className="flex min-h-[48px] items-center gap-2 pl-4 pr-1.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px]">{r.name}</span>
                  <span className="num block text-[12px] text-ink-3">{kcalText(r.kcal)} kcal · P {gText(r.protein)} g per 100 g</span>
                </span>
                <button type="button" onClick={() => toggle(r.id)} aria-pressed={fav.has(r.id)} aria-label={fav.has(r.id) ? `Remove ${r.name} from favourites` : `Add ${r.name} to favourites`} className="pressable grid size-11 shrink-0 place-items-center rounded-full">
                  <Icon name="star" size={18} strokeWidth={2} fill={fav.has(r.id) ? "currentColor" : "none"} className={fav.has(r.id) ? "text-ink" : "text-ink-4"} />
                </button>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
