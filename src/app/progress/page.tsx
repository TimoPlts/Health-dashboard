import Link from "next/link";
import { ctx } from "@/server/views";
import { weightView } from "@/server/analytics/weight";
import { goalsView } from "@/server/analytics/goals";
import { PHASE_LABEL } from "@/lib/metrics/weight-tracker";
import { Glass, LargeTitle, Page, Row, SectionHeader, Value } from "@/ui/kit";
import { featureState } from "@/server/features";
import { Spark } from "@/ui/charts/TrendChart";

export const dynamic = "force-dynamic";
export const metadata = { title: "Progress · Baseline" };

const signed = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(d)}`);

/**
 * Progress: where am I heading. Weight first (the most-checked trend), then one grouped list for everything that
 * looks back over time: history, calendar, trends, reports, goals, journal, body & energy. (docs/UX_ARCHITECTURE.md)
 */
export default async function ProgressPage() {
  const c = ctx();
  const on = featureState(c.db).on; // only the parts of Baseline that are on (lib/features.ts)
  const w = weightView(c.db, c.today, c.fb, c.tz, "30d");
  const goals = goalsView(c.db, c.today, c.fb, c.tz).set;
  const met = goals.filter((g) => g.current.status === "met").length;
  const phase = w.phases.find((p) => p.current) ?? null;
  const pct = w.goal?.progress != null ? Math.max(0, Math.min(1, w.goal.progress)) : null;
  return (
    <Page accent="body">
      <LargeTitle title="Progress" eyebrow={phase ? `${PHASE_LABEL[phase.phase.kind]} · ${phase.phase.name}` : undefined} />

      {on.weight && <Link href="/weight" transitionTypes={["nav-forward"]} className="block">
        <Glass thick className="rise pressable p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold text-ink-3">Trend weight</div>
              <div className="mt-1"><Value value={w.trendNow !== null ? w.trendNow.toFixed(1) : "—"} unit="kg" size="xl" /></div>
              <div className="mt-1 text-[13px] text-ink-2">
                {w.week.change ? <><span className="num font-semibold">{signed(w.week.change.kg)} kg</span> vs the week before</> : "Weekly change after 3 weigh-ins in each week"}
              </div>
            </div>
            <div className="pt-6">
              <Spark values={w.points.map((p) => p.trendKg)} color="var(--body)" width={110} height={44} />
            </div>
          </div>
          {w.goal && (
            <div className="mt-4 border-t border-hairline pt-3">
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="font-semibold">Goal {w.goal.kg.toFixed(1)} kg</span>
                <span className="num text-ink-3">{w.goal.remainingKg !== undefined ? `${signed(w.goal.remainingKg)} kg to go` : ""}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--track)]" role="progressbar" aria-label="Progress toward goal weight" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct === null ? undefined : Math.round(pct * 100)}>
                {pct !== null && <div className="h-full rounded-full bg-[var(--body)]" style={{ width: `${Math.max(2, pct * 100)}%` }} />}
              </div>
            </div>
          )}
          <div className="mt-3 text-[12.5px] font-semibold text-ink-2">Log, chart and phases ›</div>
        </Glass>
      </Link>}

      <SectionHeader>Over time</SectionHeader>
      <Glass className="list overflow-hidden">
        <Row href="/calendar" icon="calendar" tone="sleep" title="Calendar" subtitle="Your month at a glance" />
        {on.wearable && <Row href="/trends" icon="trends" tone="activity" title="Trends" subtitle="Any measurement over 7 days to a year" />}
        {on.goals && <Row href="/reports" icon="grid" tone="recovery" title="Reports" subtitle="This week and month vs before" />}
        {on.weight && <Row href="/weight/history" icon="body" tone="body" title="Weigh-in history" subtitle={`${w.consistency.logged} of the last ${w.consistency.days} days logged`} />}
      </Glass>

      {(on.goals || on.journal || on.wearable || (on.supplements && !on.nutrition)) && <>
        <SectionHeader>Habits & targets</SectionHeader>
        <Glass className="list overflow-hidden">
          {on.goals && <Row href="/goals" icon="check" tone="recovery" title="Goals" subtitle={goals.length ? `${met} of ${goals.length} met today` : "Set daily and weekly targets"} />}
          {on.journal && <Row href="/journal" icon="calendar" tone="vitals" title="Journal & habits" subtitle="Daily check-ins and what they relate to" />}
          {on.supplements && !on.nutrition && <Row href="/nutrition/supplements" icon="pill" tone="vitals" title="Supplements" subtitle="Checklist, history and adherence" />}
          {on.wearable && <Row href="/body" icon="flame" tone="activity" title="Body & energy" subtitle="Energy burned and estimated balance" />}
        </Glass>
      </>}
    </Page>
  );
}
