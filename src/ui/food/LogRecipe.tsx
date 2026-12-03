"use client";

import Link from "next/link";
import { useState } from "react";
import type { Meal } from "@/lib/nutrition/settings";
import { Sheet } from "../controls";
import { Icon } from "../icons";
import { AmountPicker, type PickFood } from "./AmountPicker";
import { kcalText } from "./shared";

/** "Log" for a recipe or saved meal, in two taps from its page. */
export function LogRecipe({ food, today, meal, meals }: { food: PickFood; today: string; meal: string; meals: Meal[] }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="num text-[22px] font-bold">{kcalText(food.nutrients.kcal)} <span className="text-[13px] font-semibold text-ink-3">kcal / {food.basis === "serving" ? (food.kind === "meal" ? "meal" : "serving") : "100 g"}</span></div>
        {done && <Link href="/nutrition" className="text-[13px] font-semibold text-ok">Added to today · open diary ›</Link>}
      </div>
      <Sheet title={`Log ${food.name}`} triggerClassName="inline-flex h-11 items-center gap-1.5 rounded-full bg-tint px-4 text-[15px] font-semibold text-on-tint" trigger={<><Icon name="plus" size={17} strokeWidth={2.4} />Log</>}>
        {(close) => <AmountPicker food={food} date={today} today={today} meal={meal} meals={meals} onLogged={() => { setDone(true); close(); }} onBack={close} />}
      </Sheet>
    </div>
  );
}
