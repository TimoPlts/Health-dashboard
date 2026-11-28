import Link from "next/link";
import { ctx } from "@/server/views";
import { foodPicker, nutritionDay } from "@/server/analytics/nutrition";
import { Glass, LargeTitle, Page, SectionHeader } from "@/ui/kit";
import { DateNav } from "@/ui/controls";
import { Icon } from "@/ui/icons";
import { DaySummary, MicroRow } from "@/ui/food/Summary";
import { DayActions, MealSection, WaterCard } from "@/ui/food/Diary";
import { TargetsSheet } from "@/ui/food/TargetsEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nutrition · Baseline" };

const AHEAD_DAYS = 14;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Food diary for one day: what you ate against your own targets, meal by meal; planned food kept apart. */
export default async function NutritionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const c = ctx();
  const latest = addDays(c.today, AHEAD_DAYS);
  const raw = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : c.today;
  const date = raw > latest ? latest : raw;
  const v = nutritionDay(c.db, date, c.today, c.tz, c.fb);
  const picker = foodPicker(c.db, c.today);
  const empty = v.meals.every((m) => m.entries.length === 0);

  return (
    <Page accent="food">
      <LargeTitle eyebrow={v.future ? "Planned" : v.isToday ? "Today" : "Diary"} title="Nutrition" trailing={
        <span className="flex items-center gap-2">
          <Link href="/nutrition/foods" transitionTypes={["nav-forward"]} aria-label="Foods and recipes" className="pressable glass glass-pill grid size-10 place-items-center"><Icon name="food" size={20} /></Link>
          <TargetsSheet s={v.settings} />
        </span>
      } />
      <div className="mb-4 flex justify-center"><DateNav date={date} today={c.today} latest={latest} /></div>

      <Glass thick className="rise flex flex-col gap-3 p-4" aria-label="Day summary">
        <DaySummary eaten={v.eaten} planned={v.planned} targets={v.targets} remainingKcal={v.remainingKcal} expenditure={v.expenditure} />
        <MicroRow totals={v.eaten} />
        {!v.targets.kcal && !v.targets.protein && <p className="text-[12px] text-ink-3">No targets set. Add your own under <span className="font-semibold">Targets &amp; meals</span> (gear icon); Baseline does not assume any.</p>}
      </Glass>

      <div className="mt-4 flex flex-col gap-3">
        {v.meals.map((m) => <MealSection key={m.id} m={m} date={date} today={c.today} meals={v.settings.meals} picker={picker} />)}
      </div>

      <div className="mt-4"><DayActions date={date} today={c.today} complete={v.complete} empty={empty} /></div>

      <SectionHeader>Water</SectionHeader>
      <Glass className="p-4"><WaterCard date={date} today={c.today} water={v.water} /></Glass>

      <SectionHeader>More</SectionHeader>
      <Glass className="list overflow-hidden">
        <MoreRow href="/nutrition/trends" icon="trends" title="Trends & energy balance" sub="Intake history, averages, targets, weight trend" />
        <MoreRow href="/nutrition/foods" icon="food" title="Foods, recipes & meals" sub="Your library, custom foods, recipes" />
      </Glass>
      <p className="mt-4 px-1 text-[11px] leading-snug text-ink-3">Product data from Open Food Facts (openfoodfacts.org, Open Database Licence) where you scan or search; your diary stays on this server.</p>
    </Page>
  );
}

function MoreRow({ href, icon, title, sub }: { href: string; icon: "trends" | "food"; title: string; sub: string }) {
  return (
    <Link href={href} transitionTypes={["nav-forward"]} className="hoverable flex min-h-[58px] items-center gap-3 px-4 py-2.5">
      <span className="grid size-8 place-items-center rounded-[10px] bg-[var(--fill-2)]"><Icon name={icon} size={18} /></span>
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{title}</span><span className="block truncate text-[12px] text-ink-3">{sub}</span></span>
      <Icon name="chevronRight" size={15} strokeWidth={2.4} className="text-ink-4" />
    </Link>
  );
}
