"use client";

import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { post } from "./shared";
import type { Meal } from "@/lib/nutrition/settings";
import type { NutritionDayView } from "@/server/analytics/nutrition";
import { Sheet } from "../controls";
import { Icon } from "../icons";
import { Glass, SectionHeader } from "../kit";
import { DaySummary } from "./Summary";
import { WaterCard } from "./Diary";
import { RoutineRow, type RoutineSummary } from "./Routines";
import { FoodLogger, type PickerData } from "./FoodLogger";

type Card = { eaten: NutritionDayView["eaten"]; targets: NutritionDayView["targets"]; remainingKcal: number | null; complete: boolean; entries: number; picker: PickerData; meal: string };

/** Today: what you have eaten against your targets, with Add food (meal chosen from the time of day) and Scan. */
export function NutritionTodayCard({ n, date, today, meals, water, routine, primary }: {
  n: Card; date: string; today: string; meals: Meal[]; water?: NutritionDayView["water"] | null;
  /** The routine assigned to this weekday, offered until it (or another) is applied. */
  routine?: { routines: RoutineSummary[]; assigned: RoutineSummary | null; applied: { name: string }[] } | null;
  /** The page's focal card (Today without a wearable): lifted surface, no section header above it. */
  primary?: boolean;
}) {
  const href = date === today ? "/nutrition" : `/nutrition?date=${date}`;
  return (
    <section aria-label="Nutrition">
      {!primary && <SectionHeader href={href}>Nutrition</SectionHeader>}
      <Glass thick={primary} className="rise flex flex-col gap-3 p-4">
        {n.entries === 0 ? <p className="text-[14px] text-ink-2">Nothing logged {date === today ? "yet today" : "on this day"}.</p>
          : <DaySummary eaten={n.eaten} targets={n.targets} remainingKcal={n.remainingKcal} compact />}
        <div className="flex gap-2">
          <Sheet title="Add food" triggerClassName="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-tint text-[15px] font-semibold text-on-tint" trigger={<><Icon name="plus" size={17} strokeWidth={2.4} />Add food</>} dragToDismiss={false}>
            {(close) => <FoodLogger date={date} today={today} meal={n.meal} meals={meals} picker={n.picker} close={close} />}
          </Sheet>
          <Sheet title="Scan a barcode" triggerLabel="Scan a barcode" triggerClassName="grid size-11 place-items-center rounded-full bg-[var(--fill-2)]" trigger={<Icon name="scan" size={20} strokeWidth={2} />} dragToDismiss={false}>
            {(close) => <FoodLogger date={date} today={today} meal={n.meal} meals={meals} picker={n.picker} close={close} startWith="scan" />}
          </Sheet>
          <Link href={href} transitionTypes={["nav-forward"]} className="pressable inline-flex h-11 items-center rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold">Diary</Link>
        </div>
        {routine?.assigned && !routine.applied.length && <div className="-mx-4 -mb-1 border-t border-hairline"><RoutineRow routines={routine.routines} date={date} today={today} assigned={routine.assigned} applied={routine.applied} /></div>}
        {water && <WaterRow date={date} today={today} water={water} />}
      </Glass>
    </section>
  );
}

/** Water as one row of the Nutrition card (when the separate Water card is off): total, target and one quick add. */
function WaterRow({ date, today, water }: { date: string; today: string; water: NutritionDayView["water"] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const ml = water.quick[0] ?? 250;
  const add = () => start(async () => { await post("/api/food/water", { action: "add", date, ml }); router.refresh(); });
  return (
    <div className="flex items-center gap-3 border-t border-hairline pt-3">
      <Icon name="drop" size={18} className="text-[var(--vitals)]" />
      <span className="min-w-0 flex-1 text-[14px]"><span className="num font-semibold">{(water.ml / 1000).toFixed(2)} L</span><span className="text-ink-3">{water.targetMl ? ` of ${(water.targetMl / 1000).toFixed(1)} L` : " water"}</span></span>
      {date <= today && <button type="button" disabled={pending} onClick={add} aria-label={`Add ${ml} ml of water`} className="pressable h-9 rounded-full bg-[var(--fill-2)] px-3 text-[13px] font-semibold">+{ml} ml</button>}
    </div>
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
