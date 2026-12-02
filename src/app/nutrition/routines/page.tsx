import Link from "next/link";
import { ctx, parseDate } from "@/server/views";
import { routineContext } from "@/server/analytics/daily-plan";
import { entriesFor } from "@/server/food/diary";
import { Glass, LargeTitle, Page, SectionHeader } from "@/ui/kit";
import { Icon } from "@/ui/icons";
import { NewRoutine, NewRoutineButton } from "@/ui/food/Routines";
import { WEEK_ORDER, WEEKDAY_SHORT, weekdaysText } from "@/lib/nutrition/routines";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Daily routines · Baseline" };

/** Daily routines (routines@1): saved full days of food and supplements, with the weekdays they belong to. */
export default async function RoutinesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const off = featureGate("routines"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const sp = await searchParams;
  const c = ctx();
  const date = parseDate(sp.from, c.today);
  const { routines } = routineContext(c.db, date);
  const hasDay = entriesFor(c.db, date).length > 0;
  return (
    <Page accent="food">
      <LargeTitle back={{ href: "/nutrition", label: "Nutrition" }} eyebrow="Your usual days" title="Daily routines" trailing={<NewRoutineButton date={date} hasDay={hasDay} />} />
      {routines.length === 0 ? (
        <Glass className="flex flex-col gap-3 p-5">
          <p className="text-[16px] font-semibold">No routines yet</p>
          <p className="text-[14px] text-ink-2">If you eat much the same on most days, save one such day as a routine (for example Training day and Rest day). Then fill a whole day with one tap and only adjust what changes.</p>
          <NewRoutine date={date} hasDay={hasDay} />
        </Glass>
      ) : (
        <ul className="list surface overflow-hidden rounded-[var(--radius-lg)]">
          {routines.map((r) => (
            <li key={r.id}>
              <Link href={`/nutrition/routines/${r.id}`} transitionTypes={["nav-forward"]} className="hoverable flex min-h-[64px] items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[16px] font-semibold">{r.favourite && <Icon name="star" size={14} fill="currentColor" className="text-ink-3" />}<span className="truncate">{r.name}</span></span>
                  <span className="num block truncate text-[12px] text-ink-3">{r.kcal === null ? "— kcal" : `${Math.round(r.kcal)} kcal`} · P {r.protein === null ? "—" : Math.round(r.protein)} g · {r.foods} foods{r.supplements ? ` · ${r.supplements} supplements` : ""}</span>
                  {r.weekdays.length > 0 && <span className="block truncate text-[12px] font-semibold text-ink-2">{weekdaysText(r.weekdays)}</span>}
                </span>
                <Icon name="chevronRight" size={15} strokeWidth={2.4} className="text-ink-4" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {routines.length > 0 && (
        <>
          <SectionHeader>Your week</SectionHeader>
          <Glass className="grid grid-cols-7 gap-1 p-3 text-center" aria-label="Routine per weekday">
            {WEEK_ORDER.map((d) => {
              const r = routines.find((x) => x.weekdays.includes(d));
              return <div key={d} className="min-w-0"><div className="text-[12px] font-semibold text-ink-3">{WEEKDAY_SHORT[d]}</div><div className="mt-1 truncate text-[11px] font-semibold" title={r?.name}>{r ? r.name : "—"}</div></div>;
            })}
          </Glass>
          <p className="mt-2 px-1 text-[12px] text-ink-3">Today and Nutrition offer the routine of the day. Nothing is logged until you apply it, and applied food is planned unless you choose already eaten.</p>
        </>
      )}
    </Page>
  );
}
