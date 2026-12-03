import Link from "next/link";
import { earlierPlanned, foodPicker, nutritionDay } from "@/server/analytics/nutrition";
import { Glass, LargeTitle, Page, SectionHeader } from "@/ui/kit";
import { LogFoodBar } from "@/ui/food/LogFoodBar";
import { WeekStrip } from "@/ui/WeekStrip";
import { weekStripView } from "@/server/week-strip";
import { featureState } from "@/server/features";
import { suggestedMeal } from "@/server/views";
import { fmtDateShort, fmtDayLong } from "@/ui/format";
import { Icon } from "@/ui/icons";
import { DaySummary, MicroRow } from "@/ui/food/Summary";
import { DayActions, MealSection, WaterCard } from "@/ui/food/Diary";
import { TargetsSheet } from "@/ui/food/TargetsEditor";
import { RoutineRow } from "@/ui/food/Routines";
import { routineContext, supplementDay } from "@/server/analytics/daily-plan";
import { ctx } from "@/server/views";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nutrition · Baseline" };

const AHEAD_DAYS = 14;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Food diary for one day: what you ate against your own targets, meal by meal. */
export default async function NutritionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const off = featureGate("nutrition"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const sp = await searchParams;
  const c = ctx();
  const latest = addDays(c.today, AHEAD_DAYS);
  const raw = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : c.today;
  const date = raw > latest ? latest : raw;
  const v = nutritionDay(c.db, date, c.today, c.tz, c.fb);
  const earlier = earlierPlanned(c.db);
  const others = earlier.days.filter((d) => d.date !== date);
  const picker = foodPicker(c.db, c.today);
  const empty = v.meals.every((m) => m.entries.length === 0);
  const rc = routineContext(c.db, date);
  const sd = supplementDay(c.db, date, c.tz);
  const week = weekStripView(c.db, date, c.today, c.fb, featureState(c.db).on, latest);
  const meal = suggestedMeal(v.settings.meals.map((m) => m.id), date === c.today ? Date.now() : null, c.tz);

  return (
    <Page accent="food">
      <LargeTitle eyebrow={fmtDayLong(date)} title="Nutrition" trailing={
        <span className="flex items-center gap-2">
          <Link href="/nutrition/trends" transitionTypes={["nav-forward"]} aria-label="Nutrition trends" className="pressable glass glass-pill grid size-9 place-items-center"><Icon name="trends" size={19} /></Link>
          <Link href="/nutrition/foods" transitionTypes={["nav-forward"]} aria-label="Foods, recipes and meals" className="pressable glass glass-pill grid size-9 place-items-center"><Icon name="food" size={19} /></Link>
          <TargetsSheet s={v.settings} />
        </span>
      } />
      <WeekStrip w={week} />

      <Glass thick className="rise flex flex-col gap-3 p-4" aria-label="Day summary">
        <DaySummary eaten={v.eaten} planned={v.planned} targets={v.targets} remainingKcal={v.remainingKcal} expenditure={v.expenditure} />
        {v.eaten.count > 0 && (
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-[12.5px] font-semibold text-ink-3 [&::-webkit-details-marker]:hidden">Fibre, sugars, saturated fat and salt<Icon name="chevronRight" size={13} strokeWidth={2.4} className="transition-transform group-open:rotate-90" /></summary>
            <div className="mt-3"><MicroRow totals={v.eaten} /></div>
          </details>
        )}
        {!v.targets.kcal && !v.targets.protein && <p className="text-[12px] text-ink-3">No targets set. Add your own under <span className="font-semibold">Targets &amp; meals</span> (gear icon); Baseline does not assume any.</p>}
      </Glass>

      {others.length > 0 && (
        // Entries planned before rc.8 are kept and never counted until you decide (count or delete each one).
        <div role="note" className="surface mt-3 rounded-[var(--radius-md)] px-4 py-3 text-[13px] text-ink-2">
          <span className="font-semibold text-ink">{earlier.count} {earlier.count === 1 ? "entry" : "entries"} planned earlier, not counted.</span>{" "}
          Open them to count or delete:{" "}
          {others.slice(0, 4).map((d, i) => <span key={d.date}>{i > 0 && ", "}<Link href={`/nutrition?date=${d.date}`} className="font-semibold text-tint">{fmtDateShort(Date.parse(`${d.date}T12:00:00Z`), "UTC")}</Link> ({d.n})</span>)}
          {others.length > 4 && ` and ${others.length - 4} more days`}
        </div>
      )}

      {/* The day's main actions: search (recent foods, favourites, library), the barcode scanner, favourites. */}
      <LogFoodBar date={date} today={c.today} meal={meal} meals={v.settings.meals} picker={picker} />

      <ul className="list surface rise mt-4 overflow-hidden rounded-[var(--radius-lg)]" aria-label="Routines and supplements">
        <li><RoutineRow routines={rc.routines} date={date} today={c.today} assigned={rc.assigned} applied={rc.applied} autoOpen={typeof sp.apply === "string"} /></li>
        <li>
          <Link href={`/nutrition/supplements${date !== c.today ? `?date=${date}` : ""}`} transitionTypes={["nav-forward"]} className="hoverable flex min-h-[56px] items-center gap-3 px-4 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--vitals)_18%,transparent)] text-vitals"><Icon name="pill" size={17} strokeWidth={2.2} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">Supplements</span>
              <span className="num block truncate text-[12px] text-ink-3">{sd.scheduled ? `${sd.taken} of ${sd.scheduled} taken` : sd.any ? "Nothing scheduled on this day" : "Track what you take, your own doses"}</span>
            </span>
            <Icon name="chevronRight" size={15} strokeWidth={2.4} className="text-ink-4" />
          </Link>
        </li>
      </ul>

      <div className="mt-4 flex flex-col gap-3">
        {v.meals.map((m) => <MealSection key={m.id} m={m} date={date} today={c.today} meals={v.settings.meals} picker={picker} />)}
      </div>

      <div className="mt-4"><DayActions date={date} today={c.today} complete={v.complete} empty={empty} /></div>

      <SectionHeader>Water</SectionHeader>
      <Glass className="p-4"><WaterCard date={date} today={c.today} water={v.water} /></Glass>

      <p className="mt-4 px-1 text-[11px] leading-snug text-ink-3">Product data from Open Food Facts (openfoodfacts.org, Open Database Licence) where you scan or search; your diary stays on your own device.</p>
    </Page>
  );
}

