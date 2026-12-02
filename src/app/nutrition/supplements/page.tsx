import { ctx, parseDate } from "@/server/views";
import { supplementDay, supplementView } from "@/server/analytics/daily-plan";
import { adherenceView, listSupplements } from "@/server/supplements";
import { Glass, LargeTitle, Page, SectionHeader, cx } from "@/ui/kit";
import { DateNav } from "@/ui/controls";
import { Icon } from "@/ui/icons";
import { AddSupplementButton, SupplementChecklist, SupplementRow } from "@/ui/Supplements";
import { TIME_LABEL, scheduleText } from "@/lib/supplements";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Supplements · Baseline" };

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Supplements (supplements@1): the day's checklist, your list, and adherence over the last four weeks. */
export default async function SupplementsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const off = featureGate("supplements"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const sp = await searchParams;
  const c = ctx();
  const date = parseDate(sp.date, c.today);
  const day = supplementDay(c.db, date, c.tz);
  const all = listSupplements(c.db, c.tz, true).map(supplementView);
  const dates = Array.from({ length: 28 }, (_, i) => addDays(c.today, i - 27));
  const hist = all.length ? adherenceView(c.db, dates, c.today, c.tz).filter((h) => h.adherence.scheduled > 0 || h.days.some((d) => d.state === "taken" || d.state === "skipped")) : [];
  return (
    <Page accent="food">
      <LargeTitle back={{ href: "/nutrition", label: "Nutrition" }} eyebrow={day.scheduled ? `${day.taken} of ${day.scheduled} taken` : "Your supplements"} title="Supplements" trailing={<AddSupplementButton />} />
      <div className="mb-4 flex justify-center"><DateNav date={date} today={c.today} /></div>
      {all.length === 0 ? (
        <Glass className="flex flex-col gap-2 p-5">
          <p className="text-[16px] font-semibold">No supplements yet</p>
          <p className="text-[14px] text-ink-2">Add what you take, with your own dose and days (plus button). Baseline does not suggest supplements or doses; it only keeps track of what you decided.</p>
        </Glass>
      ) : <SupplementChecklist rows={day.rows} date={date} today={c.today} />}

      {all.length > 0 && (
        <>
          <SectionHeader>Your supplements</SectionHeader>
          <ul className="list surface overflow-hidden rounded-[var(--radius-lg)]">
            {all.map((s) => (
              <li key={s.id}>
                <SupplementRow s={s} detail={[`${s.dose} ${s.unit}`, s.timeOfDay ? TIME_LABEL[s.timeOfDay] : null, s.archived ? "stopped" : scheduleText(s.weekdays), s.countNutrients ? "counts in intake" : null].filter(Boolean).join(" · ")} />
              </li>
            ))}
          </ul>
        </>
      )}

      {hist.length > 0 && (
        <>
          <SectionHeader>Last 4 weeks</SectionHeader>
          <Glass className="flex flex-col gap-3 p-4">
            {hist.map((h) => (
              <div key={h.supplement.id}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[14px] font-semibold">{h.supplement.name}</span>
                  <span className="num text-[13px] text-ink-2">{h.adherence.rate === null ? "—" : `${h.adherence.taken} of ${h.adherence.scheduled} (${Math.round(h.adherence.rate * 100)}%)`}</span>
                </div>
                <div className="mt-1.5 grid grid-cols-[repeat(28,minmax(0,1fr))] gap-[3px]" role="img" aria-label={`${h.supplement.name}: taken ${h.adherence.taken}, skipped ${h.adherence.skipped}, scheduled ${h.adherence.scheduled} in the last 28 days`}>
                  {h.days.map((d) => (
                    <span key={d.date} title={`${d.date}: ${d.state ?? "not scheduled"}`} className={cx("h-3 rounded-[3px]",
                      d.state === "taken" ? "bg-[var(--ok)]" : d.state === "skipped" ? "bg-[color-mix(in_oklab,var(--warn)_70%,transparent)]" : d.scheduled && d.date < c.today ? "bg-[var(--track)] outline outline-1 outline-[var(--ink-4)]" : "bg-[var(--fill-2)]")} />
                  ))}
                </div>
              </div>
            ))}
            <p className="text-[11px] text-ink-3">Green taken · amber skipped · outlined: scheduled, nothing recorded. This only describes what you recorded; it is not advice.</p>
          </Glass>
        </>
      )}
    </Page>
  );
}
