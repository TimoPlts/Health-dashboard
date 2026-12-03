"use client";
/** The diary's main actions (rc.5): search (recent foods, favourites, your library), the barcode scanner, favourites. */
import Link from "next/link";
import type { Meal } from "@/lib/nutrition/settings";
import { Sheet } from "../controls";
import { Icon } from "../icons";
import { FoodLogger, type PickerData } from "./FoodLogger";

export function LogFoodBar({ date, today, meal, meals, picker }: { date: string; today: string; meal: string; meals: Meal[]; picker: PickerData }) {
  return (
    <div className="mt-3 flex gap-2">
      <Sheet title="Add food" triggerClassName="pressable inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-tint text-[15px] font-semibold text-on-tint" trigger={<><Icon name="search" size={17} strokeWidth={2.4} />Log food</>} dragToDismiss={false}>
        {(close) => <FoodLogger date={date} today={today} meal={meal} meals={meals} picker={picker} close={close} />}
      </Sheet>
      <Sheet title="Scan a barcode" triggerLabel="Scan a barcode" triggerClassName="pressable grid size-11 place-items-center rounded-full bg-[var(--fill-2)]" trigger={<Icon name="scan" size={20} strokeWidth={2} />} dragToDismiss={false}>
        {(close) => <FoodLogger date={date} today={today} meal={meal} meals={meals} picker={picker} close={close} startWith="scan" />}
      </Sheet>
      <Link href="/nutrition/foods" transitionTypes={["nav-forward"]} className="pressable inline-flex h-11 items-center gap-1.5 rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold"><Icon name="star" size={16} strokeWidth={2.2} />Favourites</Link>
    </div>
  );
}
