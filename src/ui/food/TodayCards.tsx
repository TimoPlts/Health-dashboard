"use client";

import Link from "next/link";
import type { Meal } from "@/lib/nutrition/settings";
import type { NutritionDayView } from "@/server/analytics/nutrition";
import { Sheet } from "../controls";
import { Icon } from "../icons";
import { Glass, SectionHeader } from "../kit";
import { DaySummary } from "./Summary";
import { WaterCard } from "./Diary";
import { FoodLogger, type PickerData } from "./FoodLogger";

type Card = { eaten: NutritionDayView["eaten"]; targets: NutritionDayView["targets"]; remainingKcal: number | null; complete: boolean; entries: number; picker: PickerData; meal: string };

/** Today: what you have eaten against your targets, with Add food (meal chosen from the time of day) and Scan. */
export function NutritionTodayCard({ n, date, today, meals }: { n: Card; date: string; today: string; meals: Meal[] }) {
  const href = date === today ? "/nutrition" : `/nutrition?date=${date}`;
  return (
    <section aria-label="Nutrition">
      <SectionHeader href={href}>Nutrition</SectionHeader>
      <Glass className="rise flex flex-col gap-3 p-4">
        {n.entries === 0 ? <p className="text-[14px] text-ink-2">Nothing logged {date === today ? "yet today" : "on this day"}.</p>
          : <DaySummary eaten={n.eaten} targets={n.targets} remainingKcal={n.remainingKcal} compact />}
        <div className="flex gap-2">
          <Sheet title="Add food" triggerClassName="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink text-[15px] font-semibold text-bg" trigger={<><Icon name="plus" size={17} strokeWidth={2.4} />Add food</>} dragToDismiss={false}>
            {(close) => <FoodLogger date={date} today={today} meal={n.meal} meals={meals} picker={n.picker} close={close} />}
          </Sheet>
          <Sheet title="Scan a barcode" triggerLabel="Scan a barcode" triggerClassName="grid size-11 place-items-center rounded-full bg-[var(--fill-2)]" trigger={<Icon name="scan" size={20} strokeWidth={2} />} dragToDismiss={false}>
            {(close) => <FoodLogger date={date} today={today} meal={n.meal} meals={meals} picker={n.picker} close={close} startWith="scan" />}
          </Sheet>
          <Link href={href} transitionTypes={["nav-forward"]} className="pressable inline-flex h-11 items-center rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold">Diary</Link>
        </div>
      </Glass>
    </section>
  );
}

export function WaterTodayCard({ date, today, water }: { date: string; today: string; water: NutritionDayView["water"] }) {
  return (
    <section aria-label="Water">
      <SectionHeader href="/nutrition">Water</SectionHeader>
      <Glass className="rise p-4"><WaterCard date={date} today={today} water={water} compact /></Glass>
    </section>
  );
}
