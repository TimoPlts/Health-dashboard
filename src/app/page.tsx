import Link from "next/link";
import { fromToday } from "@/lib/nav";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { hasAnyData } from "@/server/queries";
import { ctx, parseDate, todayView } from "@/server/views";
import { METRICS, GROUP_LABEL } from "@/server/analytics/registry";
import { Badge, Calibrating, Delta, Glass, Label, LargeTitle, Page, Row, SectionHeader, Value, cx, toneVar } from "@/ui/kit";
import { Ring } from "@/ui/charts/Ring";
import { Spark } from "@/ui/charts/TrendChart";
import { formatValue } from "@/ui/value-format";
import { Hypnogram } from "@/ui/charts/Hypnogram";
import { Icon } from "@/ui/icons";
import { fmtDayLong, fmtDuration, fmtNumber, fmtTime } from "@/ui/format";
import { SyncStatus } from "@/ui/SyncStatus";
import { featureState } from "@/server/features";
import { getConnection } from "@/server/connections";
import { TODAY_CARDS } from "@/lib/today-layout";
import type { FeatureKey } from "@/lib/features";
import { TodayCustomizer } from "@/ui/TodayCustomizer";
import { GOAL_TONE, STATUS_TEXT, formatGoalValue, formatTarget } from "@/ui/goal-format";
import { db } from "@/server/db/client";
import type { TodayCardId } from "@/lib/today-layout";
import { WeightQuickLog } from "@/ui/WeightQuickLog";
import { WeightTodayCard } from "@/ui/WeightTodayCard";
import { planDayLabel, plannedFor } from "@/lib/metrics/training-plan";
import { NutritionTodayCard, WaterTodayCard } from "@/ui/food/TodayCards";
import { SupplementChecklist } from "@/ui/Supplements";
import { routineContext, supplementDay } from "@/server/analytics/daily-plan";
import { WeekStrip } from "@/ui/WeekStrip";
import { weekStripView } from "@/server/week-strip";
import { QuickActions, type QuickData } from "@/ui/QuickActions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Today · Baseline" };

const READINESS_COPY = {
  ready: { title: "Ready to train", body: "HRV, resting heart rate and load are all within your normal range." },
  caution: { title: "Train with care", body: "One marker is outside your normal range. Keep intensity moderate." },
  recover: { title: "Prioritise recovery", body: "Several markers are outside your normal range. An easy day would fit." },
} as const;

type View = ReturnType<typeof todayView>;
type Vital = View["vitals"][number];

export default async function Today({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = featureState(db());
  // A new, empty installation chooses how it will use Baseline first (Google is optional there).
  if (!f.configured && !hasAnyData(db())) redirect("/welcome");
  const c = ctx();
  const v = todayView(parseDate(sp.date, c.today));
  const sd = supplementDay(c.db, v.date, c.tz);
  const cards: Record<TodayCardId, ReactNode> = {
    hero: <Hero v={v} timeline={`/timeline${v.date !== v.today ? `?date=${v.date}` : ""}`} />,
    weight: (
      <section aria-label="Weight">
        <SectionHeader href="/weight">Weight</SectionHeader>
        <Glass className="rise p-4">{v.date === v.today ? <WeightTodayCard q={v.weight} /> : <WeightQuickLog q={v.weight} compact />}</Glass>
      </section>
    ),
    nutrition: <NutritionTodayCard n={v.nutrition} date={v.date} today={v.today} meals={v.settings.nutrition.meals} water={v.layout.hidden.includes("water") && !f.on.hydration ? v.nutrition.water : null} routine={routineContext(c.db, v.date)} primary={!f.on.wearable} />,
    supplements: sd.scheduled > 0 ? (
      <section aria-label="Supplements">
        <SectionHeader href={`/nutrition/supplements${v.date !== v.today ? `?date=${v.date}` : ""}`}>Supplements</SectionHeader>
        <SupplementChecklist rows={sd.rows.filter((r) => r.scheduled)} date={v.date} today={v.today} compact />
      </section>
    ) : null,
    water: v.nutrition.water.targetMl || v.nutrition.water.ml > 0 ? <WaterTodayCard date={v.date} today={v.today} water={v.nutrition.water} /> : null,
    goals: <GoalsCard v={v} />,
    lastNight: <LastNight v={v} />,
    favorites: v.favorites.length ? (
      <section>
        <SectionHeader>Favourites</SectionHeader>
        <div className="grid grid-cols-2 gap-3">{v.favorites.map((x, i) => <VitalTile key={x.def.id} x={x} i={i} />)}</div>
      </section>
    ) : null,
    vitals: (
      <section>
        <SectionHeader href="/health">Vitals</SectionHeader>
        <div className="grid grid-cols-2 gap-3">{v.vitals.map((x, i) => <VitalTile key={x.def.id} x={x} i={i} />)}</div>
      </section>
    ),
    activity: <Activity v={v} />,
    journal: <JournalCard v={v} />,
    workouts: <Workouts v={v} />,
  };
  // Adaptive Today (lib/features.ts): cards of turned-off parts are not shown (their saved place is kept).
  const google = getConnection(c.db, "google");
  // Wearable chosen, never connected and no wearable data at all: an invitation instead of empty rings. Any synced or
  // imported data keeps its rings, whatever the connection state (a disconnected account never hides data).
  if (f.on.wearable && !google && !hasAnyData(c.db)) cards.hero = <ConnectWearable />;
  // Without a wearable and without a saved layout, lead with what is logged by hand.
  const layout = f.on.wearable || v.settings.todayLayout ? v.layout
    : { ...v.layout, order: [...NO_WEARABLE_ORDER, ...v.layout.order.filter((id) => !NO_WEARABLE_ORDER.includes(id))], hidden: NO_WEARABLE_HIDDEN };
  const shown = layout.order.filter((id) => f.on[CARD_FEATURE[id]] && !layout.hidden.includes(id) && cards[id] !== null);
  // The page's focal point (rc.5): recovery, sleep and load with a wearable; otherwise the day's nutrition. It leads the
  // page whatever its place in a saved layout; the other cards keep their saved order.
  const focal: TodayCardId | null = f.on.wearable && shown.includes("hero") ? "hero" : f.on.nutrition && shown.includes("nutrition") ? "nutrition" : null;
  const visible = shown.filter((id) => id !== focal);
  const showSync = f.on.wearable || (!!google && google.status !== "disconnected");
  const quick: QuickData = {
    date: v.date, today: v.today,
    weight: f.on.weight ? v.weight : null,
    water: f.on.hydration ? { ml: v.nutrition.water.ml, targetMl: v.nutrition.water.targetMl, quick: v.nutrition.water.quick[0] ?? 250 } : null,
    supplements: f.on.supplements && sd.any ? { taken: sd.taken, scheduled: sd.scheduled, next: (() => { const r = sd.rows.find((x) => x.scheduled && x.state === "planned"); return r ? { id: r.supplement.id, name: r.supplement.name } : null; })() } : null,
  };
  const week = weekStripView(c.db, v.date, v.today, c.fb, f.on);

  return (
    <Page accent="recovery">
      <LargeTitle eyebrow={fmtDayLong(v.date)} title={v.date === v.today ? "Today" : "Summary"}
        trailing={<>
          {showSync && <SyncStatus />}
          <Link href={`/calendar${v.date !== v.today ? `?month=${v.date.slice(0, 7)}` : ""}`} transitionTypes={["nav-forward"]} aria-label="Calendar" className="glass glass-pill pressable grid size-9 place-items-center text-ink"><Icon name="calendar" size={19} /></Link>
          <Link href="/settings" transitionTypes={["nav-forward"]} aria-label="Settings" className="glass glass-pill pressable grid size-9 place-items-center text-ink"><Icon name="settings" size={19} /></Link>
        </>} />
      <WeekStrip w={week} />
      {focal && <div className="mb-3">{cards[focal]}</div>}
      <QuickActions d={quick} />
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6">
        {visible.map((id) => <div key={id} className={cx(id === "hero" && "lg:col-span-2")}>{cards[id]}</div>)}
      </div>
      <div className="mt-6 flex justify-center">
        <TodayCustomizer layout={v.layout} available={TODAY_CARDS.map((x) => x.id).filter((id) => f.on[CARD_FEATURE[id]])} metrics={METRICS.map((m) => ({ id: m.id, label: m.short ?? m.label, group: GROUP_LABEL[m.group] }))} />
      </div>
    </Page>
  );
}

function Hero({ v, timeline }: { v: View; timeline: string }) {
  const { day } = v;
  const rec = day.recovery, sleep = day.sleepScore, load = day.strain, ready = day.readiness;
  const dateQ = v.date !== v.today ? `?date=${v.date}` : "";
  const verdict = ready.status === "ok" ? READINESS_COPY[ready.level] : null;
  return (
    <Glass thick className="rise p-4" aria-label="Recovery, sleep and load">
      {/* Focal point: recovery with the day's readiness in words. */}
      <div className="flex items-center gap-4">
        <Link href="/metric/recovery" transitionTypes={["nav-forward"]} className="pressable shrink-0" aria-label={rec.status === "ok" ? `Recovery ${Math.round(rec.score)}, details` : "Recovery, details"}>
          <Ring value={rec.status === "ok" ? rec.score : null} color={toneVar("recovery")} size={92} stroke={9} label={rec.status === "ok" ? `Recovery ${Math.round(rec.score)}` : "Recovery calibrating"}>
            {rec.status === "ok" ? <span className="flex flex-col items-center leading-none"><Value value={String(Math.round(rec.score))} size="md" /><span className="mt-1 text-[10.5px] font-semibold text-ink-3">Recovery</span></span>
              : rec.status === "calibrating" ? <span className="num text-[14px] font-semibold text-ink-3">{rec.hrv?.have ?? 0}/14</span>
              : <span className="text-[22px] text-ink-4">—</span>}
          </Ring>
        </Link>
        <div className="min-w-0 flex-1">
          {verdict ? (
            <>
              <div className="flex items-center gap-2"><span className={cx("size-2 shrink-0 rounded-full", ready.status === "ok" && ready.level === "ready" ? "bg-ok" : ready.status === "ok" && ready.level === "caution" ? "bg-warn" : "bg-danger")} aria-hidden="true" /><span className="text-[17px] leading-tight font-semibold">{verdict.title}</span></div>
              <p className="mt-1 text-[13px] leading-snug text-ink-2">{verdict.body}</p>
            </>
          ) : ready.status === "calibrating" ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-[15px] font-semibold">Learning your normal</p>
              <Calibrating have={ready.have} need={ready.need} what="HRV baseline" compact />
            </div>
          ) : <p className="text-[13px] text-ink-2">{ready.reason}</p>}
        </div>
      </div>

      {/* Sleep and load: two figures, each one tap from its detail. */}
      <div className="mt-4 grid grid-cols-2 border-t border-hairline pt-3">
        <Link href={`/sleep${dateQ}`} transitionTypes={["tab"]} className="pressable min-w-0 pr-3">
          <Label icon="sleep" tone="sleep">Sleep</Label>
          <div className="mt-1 flex items-baseline gap-2">
            {sleep ? <Value value={String(Math.round(sleep.score))} size="md" /> : <span className="num text-[24px] font-semibold text-ink-4">—</span>}
            {day.night?.minutesAsleep != null && <span className="num text-[13px] text-ink-3">{fmtDuration(day.night.minutesAsleep, { compact: true })}</span>}
          </div>
        </Link>
        <Link href="/metric/strain" transitionTypes={["nav-forward"]} className="pressable min-w-0 border-l border-hairline pl-3">
          <Label icon="bolt" tone="load">{v.date === v.today ? "Load so far" : "Load"}</Label>
          <div className="mt-1">{load !== null ? <Value value={String(Math.round(load))} size="md" /> : <span className="num text-[24px] font-semibold text-ink-4">—</span>}</div>
        </Link>
      </div>

      {/* The reasons and the day's timeline stay one tap away (progressive disclosure). */}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-hairline pt-2.5">
        {ready.status === "ok" && day.flags.length > 0 ? (
          <details className="group min-w-0 flex-1">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-[13px] font-semibold text-ink-2 [&::-webkit-details-marker]:hidden">
              {day.flags.length} {day.flags.length === 1 ? "signal" : "signals"} outside your normal<Icon name="chevronRight" size={13} strokeWidth={2.4} className="transition-transform group-open:rotate-90" />
            </summary>
            <ul className="mt-2 flex flex-col gap-1.5">
              {day.flags.map((fl) => <li key={fl.id} className="text-[13px] leading-snug"><span className="font-semibold">{fl.label}</span> <span className="text-ink-3">· {fl.detail}</span></li>)}
            </ul>
          </details>
        ) : <span className="text-[13px] text-ink-3">{ready.status === "ok" ? "All signals within your normal" : " "}</span>}
        <Link href={timeline} transitionTypes={["nav-forward"]} className="pressable flex shrink-0 items-center gap-1 self-start text-[13px] font-semibold text-tint"><Icon name="clock" size={15} strokeWidth={2.2} />Timeline</Link>
      </div>
    </Glass>
  );
}

function GoalsCard({ v }: { v: View }) {
  if (v.date !== v.today) return null;
  return (
    <section>
      <SectionHeader href={fromToday("/goals")}>Goals</SectionHeader>
      {v.goals.length ? (
        <Glass className="rise grid grid-cols-2 gap-x-3 gap-y-4 p-4 sm:grid-cols-4">
          {v.goals.map((g) => {
            const clock = g.def.kind !== "atLeast";
            const frac = !clock && g.current.value !== null ? Math.min(1, g.current.value / g.target) : null;
            return (
              <Link key={g.def.id} href={fromToday("/goals")} transitionTypes={["nav-forward"]} className="pressable flex items-center gap-2.5">
                <Ring value={clock ? (g.current.status === "met" ? 1 : null) : frac} max={1} color={toneVar(GOAL_TONE[g.def.id])} size={44} stroke={5}
                  label={`${g.def.label}: ${STATUS_TEXT[g.current.status]}`}><span className="text-[10px] font-bold">{clock ? (g.current.status === "met" ? "✓" : "") : frac !== null ? `${Math.round(frac * 100)}` : ""}</span></Ring>
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-semibold text-ink-3">{g.def.label}</span>
                  <span className="num block truncate text-[14px] font-semibold">{formatGoalValue(g.def.id, g.current.value)} <span className="text-[11px] text-ink-3">/ {formatTarget(g.def.id, g.target)}</span></span>
                </span>
              </Link>
            );
          })}
        </Glass>
      ) : (
        <Link href={fromToday("/goals")} transitionTypes={["nav-forward"]} className="surface pressable flex items-center justify-between p-4 text-[14px]">
          <span><span className="block font-semibold">Set your goals</span><span className="text-[12px] text-ink-3">Steps, sleep, bedtime, Zone 2, Active Zone Minutes…</span></span>
          <span className="text-ink-4"><Icon name="chevronRight" size={15} strokeWidth={2.4} /></span>
        </Link>
      )}
    </section>
  );
}

function LastNight({ v }: { v: View }) {
  const { day } = v;
  return (
    <section>
      <SectionHeader href={`/sleep${v.date !== v.today ? `?date=${v.date}` : ""}`}>Last night</SectionHeader>
      <Glass className="rise rise-1 p-4">
        {day.night ? (
          <>
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <Label icon="sleep" tone="sleep">Time asleep</Label>
                <div className="mt-1"><Value value={fmtDuration(day.night.minutesAsleep, { compact: true })} size="lg" /></div>
              </div>
              <div className="text-right text-[13px] text-ink-3 tabular">
                {fmtTime(day.night.startMs, v.tz)} – {fmtTime(day.night.endMs, v.tz)}
                {day.sleepDebtMin !== null && day.sleepDebtNights >= 3 && <div className="mt-0.5 font-semibold text-ink-2">Debt {fmtDuration(day.sleepDebtMin, { compact: true })} <span className="font-normal text-ink-3">· 7 nights</span></div>}
              </div>
            </div>
            <Hypnogram segments={v.sleepStages} startMs={day.night.startMs} endMs={day.night.endMs} timeZone={v.tz} height={88} />
          </>
        ) : <p className="py-4 text-center text-[14px] text-ink-3">No sleep recorded for this night.</p>}
      </Glass>
    </section>
  );
}

function VitalTile({ x, i }: { x: Vital; i: number }) {
  const dev = x.value !== null && x.base ? x.value - x.base.mean : null;
  const fmt = x.def.clock ? "clock" : x.def.unit === "h" && x.def.group === "sleep" ? "hours" : "number";
  return (
    <Link href={`/metric/${x.def.id}`} transitionTypes={["nav-forward"]} className={cx("surface pressable rise flex flex-col gap-2 p-3.5", `rise-${Math.min(4, i + 1)}`)}>
      <Label tone={x.def.tone} icon={x.def.group === "heart" ? "heart" : x.def.id === "respiratory_rate" ? "lungs" : x.def.id === "spo2" ? "drop" : x.def.group === "sleep" ? "sleep" : x.def.group === "activity" ? "steps" : "thermo"}>{x.def.short ?? x.def.label}</Label>
      <div className="flex items-end justify-between gap-1">
        <Value className="whitespace-nowrap" value={x.value === null ? "—" : formatValue(x.value, fmt, x.def.decimals, x.def.clockBase ?? 0)} unit={fmt === "number" ? x.def.unit : undefined} />
        <Spark values={x.spark} color={toneVar(x.def.tone)} width={58} height={24} />
      </div>
      <div className="h-4 text-[12px]">
        {x.base ? <Delta value={dev} digits={x.def.decimals} unit={x.def.unit} suffix="vs baseline" />
          : x.calibrating ? <span className="text-ink-3">Baseline {x.calibrating.have}/14 days</span> : <span className="text-ink-4">{x.def.baseline ? "No baseline" : " "}</span>}
      </div>
    </Link>
  );
}

function Activity({ v }: { v: View }) {
  return (
    <section>
      <SectionHeader href="/metric/steps">Activity</SectionHeader>
      <Glass className="rise list overflow-hidden">
        {[
          { id: "steps", icon: "steps" as const, v: fmtNumber(v.activity.steps), u: "" },
          { id: "active_kcal", icon: "flame" as const, v: fmtNumber(v.activity.activeKcal), u: "kcal", est: true },
          { id: "total_kcal", icon: "flame" as const, v: fmtNumber(v.activity.totalKcal), u: "kcal", est: true },
          { id: "azm", icon: "heart" as const, v: fmtNumber(v.activity.azm), u: "AZM" },
          { id: "zone2", icon: "bolt" as const, v: fmtNumber(v.zone2), u: "min" },
          { id: "distance", icon: "steps" as const, v: fmtNumber(v.activity.distance, 2), u: "km" },
        ].map((r) => (
          <Row key={r.id} href={`/metric/${r.id}`} icon={r.icon} tone={r.id === "azm" ? "heart" : r.id === "zone2" ? "load" : "activity"}
            title={<span>{r.id === "steps" ? "Steps" : r.id === "active_kcal" ? "Active energy" : r.id === "total_kcal" ? "Total energy" : r.id === "azm" ? "Active Zone Minutes" : r.id === "zone2" ? "Zone 2" : "Distance"}{r.est ? <span className="ml-1.5 align-middle"><Badge>est.</Badge></span> : null}</span>}
            trailing={<Value value={r.v} unit={r.u} size="sm" />} />
        ))}
      </Glass>
    </section>
  );
}

function JournalCard({ v }: { v: View }) {
  const j = v.journal;
  return (
    <section>
      <SectionHeader href={fromToday("/journal", { date: v.date !== v.today ? v.date : undefined })}>Journal</SectionHeader>
      <Link href={fromToday("/journal", { date: v.date !== v.today ? v.date : undefined })} transitionTypes={["nav-forward"]} className="surface pressable rise flex items-center gap-3 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--recovery)_18%,transparent)] text-recovery"><Icon name="check" size={18} strokeWidth={2.4} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{j.logged === 0 ? (v.date === v.today ? "Log today's habits" : "Log habits for this day") : `${j.logged} of ${j.habits} logged`}</span>
          <span className="block text-[12px] text-ink-3">Caffeine, alcohol, stress, stretching, … — a few taps</span>
        </span>
        <span className="text-ink-4"><Icon name="chevronRight" size={15} strokeWidth={2.4} /></span>
      </Link>
    </section>
  );
}

/** Today's training: what the plan says and what was recorded. Labelling a workout is one tap from here. */
function Workouts({ v }: { v: View }) {
  const planned = plannedFor(v.settings.trainingPlan, v.date);
  const plan = v.settings.trainingPlan ? (planned.kind === "train" ? planDayLabel(planned) : planned.kind === "rest" ? "Rest day" : null) : null;
  return (
    <section>
      <SectionHeader href="/training">{v.date === v.today ? "Today's training" : "Training"}</SectionHeader>
      <Glass className="list overflow-hidden">
        {plan && (
          <Row href="/training/plan" icon="calendar" tone="load" title={<span>Planned · {plan}</span>}
            subtitle={v.workouts.length ? "See how it compares in the planner" : planned.kind === "rest" ? "Recovery is part of the plan" : "Not recorded yet"} />
        )}
        {v.workouts.map((w) => (
          <Row key={w.id} href={`/training/${encodeURIComponent(w.id)}`} icon={w.type.includes("WALK") || w.type.includes("RUN") ? "steps" : "bolt"} tone="load" title={w.title}
            subtitle={`${fmtTime(w.startMs, v.tz)} · ${fmtDuration(w.durationMin, { compact: true })}${w.hr?.stats.avgBpm ? ` · avg ${Math.round(w.hr.stats.avgBpm)} bpm` : ""}${w.excluded ? " · excluded" : ""}`}
            trailing={w.hr?.load ? <Value value={String(Math.round(w.hr.load.trimp))} unit="load" size="sm" /> : undefined} />
        ))}
        {!plan && !v.workouts.length && <p className="p-4 text-center text-[14px] text-ink-3">No workouts recorded{v.settings.trainingPlan ? "" : " · set up a weekly plan in Training"}.</p>}
      </Glass>
    </section>
  );
}

/** The part of Baseline each Today card belongs to (lib/features.ts). */
const CARD_FEATURE: Record<TodayCardId, FeatureKey> = {
  hero: "wearable", lastNight: "wearable", favorites: "wearable", vitals: "wearable", activity: "wearable",
  weight: "weight", nutrition: "nutrition", supplements: "supplements", water: "hydration", goals: "goals", journal: "journal", workouts: "training",
};
// Without a wearable (and no saved layout): nutrition leads; weight, water and supplements are the quick actions above.
const NO_WEARABLE_ORDER: TodayCardId[] = ["nutrition", "workouts", "goals", "journal", "weight", "supplements", "water"];
const NO_WEARABLE_HIDDEN: TodayCardId[] = ["weight", "supplements", "water"];

/** A wearable is chosen but Google Health was never connected: invite, instead of showing empty rings. */
function ConnectWearable() {
  return (
    <Glass thick className="rise p-5" as="section" aria-label="Connect your wearable">
      <div className="text-[17px] font-semibold">Connect your wearable</div>
      <p className="mt-1 text-[14px] text-ink-2">Recovery, sleep and training load appear once Google Health is connected (Fitbit and other compatible devices).</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link href="/settings#connections" className="pressable inline-flex h-10 items-center rounded-full bg-tint px-4 text-[14px] font-semibold text-on-tint">Connect Google Health</Link>
        <Link href="/settings#personalize" className="pressable text-[14px] font-semibold text-ink-2">No wearable? Personalize ›</Link>
      </div>
    </Glass>
  );
}
