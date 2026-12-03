import Link from "next/link";
import { GROUP_LABEL, type MetricGroup } from "@/server/analytics/registry";
import { ctx, healthIndex } from "@/server/views";
import { computeScores } from "@/server/analytics/scores";
import { monitorView } from "@/server/analytics/monitor";
import { POSITION_TEXT } from "@/lib/metrics/personal-range";
import { Badge, Disclosure, Glass, LargeTitle, Page, Row, SectionHeader, toneVar, cx } from "@/ui/kit";
import { formatValue } from "@/ui/value-format";
import { fmtDuration } from "@/ui/format";
import { Icon } from "@/ui/icons";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Health · Baseline" };

const ORDER: MetricGroup[] = ["recovery", "heart", "sleep", "vitals", "activity", "load", "body"];
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const SHORT_POS = { within: "Within normal", above: "Above normal", below: "Below normal", wellAbove: "Well above normal", wellBelow: "Well below normal" } as const;

/**
 * Health: how is my body. Today's recovery and sleep first, then the key vitals against your normal, then every
 * measurement one tap away (all 68, grouped, behind "All measurements"). docs/UX_ARCHITECTURE.md
 */
export default async function HealthPage() {
  const off = featureGate("wearable"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const c = ctx();
  const day = computeScores(c.db, c.today, c.today, c.fb).get(c.today)!;
  const monitor = monitorView(c.db, c.today, c.fb);
  const key = monitor.slice(0, 6);
  const outside = monitor.filter((m) => m.deviation?.position && m.deviation.position !== "within").length;
  // Only measurements with a computed range can be inside or outside it (empty or calibrating ones are neither).
  const compared = monitor.filter((m) => m.deviation?.position).length;
  const rows = healthIndex(c.today, c);
  const rec = day.recovery;
  return (
    <Page accent="heart">
      <LargeTitle title="Health" />

      <Glass thick className="rise list overflow-hidden">
        <Row href="/metric/recovery" icon="recovery" tone="recovery" title="Recovery"
          subtitle={rec.status === "ok" ? "From HRV and resting HR" : rec.status === "calibrating" ? `Learning your normal · ${rec.hrv?.have ?? 0} of 14 nights` : "Needs HRV from last night"}
          trailing={<span className="num text-[22px] font-bold">{rec.status === "ok" ? Math.round(rec.score) : "—"}</span>} />
        <Row href="/sleep" icon="sleep" tone="sleep" title="Sleep"
          subtitle={day.night?.minutesAsleep != null ? `${fmtDuration(day.night.minutesAsleep, { compact: true })} asleep last night` : "No sleep recorded last night"}
          trailing={<span className="num text-[22px] font-bold">{day.sleepScore ? Math.round(day.sleepScore.score) : "—"}</span>} />
        <Row href="/monitor" icon="pulse" tone="vitals" title="Health monitor"
          subtitle={!compared ? "Normal ranges still calibrating" : outside ? `${outside} of ${compared} outside your normal` : `All ${compared} within your normal`}
          />
      </Glass>

      <SectionHeader href="/monitor">Vitals</SectionHeader>
      <Glass className="list overflow-hidden">
        {key.map((m) => {
          const def = m.def;
          const pos = m.deviation?.position ?? null;
          return (
            <Link key={def.id} href={`/metric/${def.id}`} transitionTypes={["nav-forward"]} className="pressable hoverable flex min-h-[58px] items-center gap-3 px-4 py-2.5">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-[8px]" style={{ color: toneVar(def.tone), background: `color-mix(in oklab, ${toneVar(def.tone)} 15%, transparent)` }} aria-hidden="true">
                <Icon name={def.group === "heart" ? "heart" : def.id === "respiratory_rate" ? "lungs" : def.id === "spo2" ? "drop" : def.group === "sleep" ? "sleep" : def.group === "activity" ? "steps" : "thermo"} size={17} strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-medium">{def.short ?? def.label}</span>
                <span className={cx("block truncate text-[12px]", pos && pos !== "within" ? "font-semibold text-ink-2" : "text-ink-3")}>
                  {pos ? <span title={POSITION_TEXT[pos]}>{SHORT_POS[pos]}</span> : m.range?.status === "calibrating" ? `Calibrating ${m.range.have}/${m.range.need}` : m.latest ? "No range" : "No data yet"}
                </span>
              </span>
              <span className="num shrink-0 text-right text-[17px] font-semibold">
                {m.latest ? formatValue(m.latest.value, "number", def.decimals, 0) : <span className="text-ink-4">—</span>}
                {m.latest && def.unit && <span className="ml-0.5 text-[11px] font-semibold text-ink-3">{def.unit}</span>}
              </span>
              <Icon name="chevronRight" size={15} strokeWidth={2.4} className="text-ink-4" />
            </Link>
          );
        })}
      </Glass>

      <SectionHeader>More</SectionHeader>
      <Glass className="list overflow-hidden">
        <Row href="/timeline" icon="clock" tone="heart" title="Daily timeline" subtitle="Your day on one 24-hour axis" />
      </Glass>

      <Disclosure title="All measurements" summary={`${rows.filter((r) => r.latest).length} of ${rows.length} with data`}>
        <div className="-mx-4 lg:grid lg:grid-cols-2 lg:gap-x-6">
          {ORDER.map((g) => {
            const items = rows.filter((r) => r.def.group === g || (g === "recovery" && r.def.id === "recovery"));
            if (!items.length) return null;
            return (
              <section key={g} aria-label={GROUP_LABEL[g]}>
                <h3 className="px-4 pt-4 pb-1 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">{g === "body" ? "Body & energy" : GROUP_LABEL[g]}</h3>
                <div className="list">
                  {items.map(({ def, latest }) => {
                    const fmt = def.clock ? "clock" : def.unit === "h" && def.group === "sleep" ? "hours" : "number";
                    return (
                      <Link key={def.id} href={`/metric/${def.id}`} transitionTypes={["nav-forward"]} className="pressable hoverable flex min-h-[52px] items-center gap-3 px-4 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[15px] leading-tight">{def.label}{def.estimate && <Badge>est.</Badge>}</div>
                          <div className="truncate text-[12px] text-ink-3">{latest ? (latest.date === c.today ? (def.agg === "sum" ? "Today so far" : "Today") : dayFmt.format(Date.parse(`${latest.date}T12:00:00Z`))) : "No data yet"}</div>
                        </div>
                        <div className="num shrink-0 text-right text-[15px] font-semibold">
                          {latest ? formatValue(latest.value, fmt, def.decimals, def.clockBase ?? 0) : <span className="text-ink-4">—</span>}
                          {latest && def.unit && fmt === "number" && <span className="ml-0.5 text-[11px] font-semibold text-ink-3">{def.unit}</span>}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </Disclosure>
    </Page>
  );
}
