import { ctx } from "@/server/views";
import { isNutritionRange, nutritionHistory } from "@/server/analytics/nutrition";
import { PHASE_LABEL } from "@/lib/metrics/weight-tracker";
import { Badge, Glass, LargeTitle, Page, SectionHeader, cx } from "@/ui/kit";
import { Segmented } from "@/ui/controls";
import { TrendChart } from "@/ui/charts/TrendChart";
import { IntakeChart } from "@/ui/charts/IntakeChart";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nutrition trends · Baseline" };

const RANGES = [{ value: "7d", label: "7D" }, { value: "30d", label: "30D" }, { value: "90d", label: "90D" }, { value: "6m", label: "6M" }, { value: "1y", label: "1Y" }, { value: "all", label: "All" }];
const k = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Math.round(v).toLocaleString("en-GB"));
const g = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v)} g`);
const signed = (v: number | null | undefined, unit: string, d = 0) => (v === null || v === undefined ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(d)} ${unit}`);
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

/** Nutrition history: intake vs targets, macros, estimated energy balance and the weight trend (separate charts). */
export default async function NutritionTrends({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const off = featureGate("nutrition"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const sp = await searchParams;
  const c = ctx();
  const range = isNutritionRange(sp.range) ? sp.range : "30d";
  const h = nutritionHistory(c.db, c.today, c.fb, range);
  const past = h.days.filter((d) => d.date < c.today);
  const logged = past.filter((d) => d.count > 0).length;
  const t = h.targets;

  return (
    <Page accent="food">
      <LargeTitle back={{ href: "/nutrition", label: "Nutrition" }} eyebrow="History" title="Nutrition trends" />
      <Segmented param="range" value={range} options={RANGES} />

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile k="Average intake" v={`${k(h.average.values.kcal)}`} u="kcal/day" s={`${h.average.days} complete days`} />
        <Tile k="Average protein" v={g(h.average.values.protein)} u="/day" s={t.protein ? `target ${t.protein} g` : "no target set"} />
        <Tile k="Logged days" v={`${logged}/${past.length}`} u="" s={`${past.filter((d) => d.complete).length} marked complete`} />
        <Tile k="Est. energy balance" v={signed(h.balance.mean, "kcal")} u="/day" s={h.balance.mean === null ? `needs ${h.balance.need} complete days with expenditure (${h.balance.have})` : `mean of ${h.balance.have} days`} />
      </div>

      <SectionHeader>Calories</SectionHeader>
      <Glass className="p-4"><IntakeChart days={h.days} target={t.kcal} /></Glass>

      <SectionHeader>Protein</SectionHeader>
      <Glass className="p-4">
        <TrendChart label="Protein per day" kind="bar" color="var(--protein)" unit="g" zero points={h.days.map((d) => ({ date: d.date, value: d.count ? d.protein : null }))} target={t.protein ? { value: t.protein, label: "Target" } : null} height={150} />
      </Glass>

      <SectionHeader>Macro distribution</SectionHeader>
      <Glass className="p-4">
        {h.split ? (
          <>
            <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`Energy from protein ${Math.round(h.split.protein * 100)} %, carbohydrates ${Math.round(h.split.carbs * 100)} %, fat ${Math.round(h.split.fat * 100)} %`}>
              <div style={{ width: `${h.split.protein * 100}%`, background: "var(--protein)" }} /><div style={{ width: `${h.split.carbs * 100}%`, background: "var(--carbs)" }} /><div style={{ width: `${h.split.fat * 100}%`, background: "var(--fat)" }} />
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-[13px]">
              {([["Protein", "protein", "var(--protein)"], ["Carbs", "carbs", "var(--carbs)"], ["Fat", "fat", "var(--fat)"]] as const).map(([l, key, col]) => (
                <div key={key}><span className="flex items-center gap-1.5 font-semibold"><span className="size-2 rounded-full" style={{ background: col }} />{l}</span>
                  <span className="num text-ink-2">{Math.round(h.split![key] * 100)} % · {g(h.average.values[key])}{t[key] ? ` (target ${t[key]} g)` : ""}</span></div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-3">Share of energy from each macro (4 / 4 / 9 kcal per g), averaged over complete days.</p>
          </>
        ) : <p className="text-[14px] text-ink-3">Needs complete days with protein, carbohydrate and fat.</p>}
      </Glass>

      {(h.adherence.kcal || h.adherence.protein) && (
        <>
          <SectionHeader>Target adherence</SectionHeader>
          <Glass className="grid grid-cols-2 gap-3 p-4 text-[14px]">
            {h.adherence.kcal && <div><div className="num text-[20px] font-bold">{h.adherence.kcal.within}/{h.adherence.kcal.of}</div><div className="text-[12px] text-ink-3">days within ±10 % of {t.kcal} kcal</div></div>}
            {h.adherence.protein && <div><div className="num text-[20px] font-bold">{h.adherence.protein.reached}/{h.adherence.protein.of}</div><div className="text-[12px] text-ink-3">days reaching {t.protein} g protein</div></div>}
          </Glass>
        </>
      )}

      <SectionHeader>Estimated energy balance</SectionHeader>
      <Glass className="p-4">
        <TrendChart label="Estimated daily energy balance" kind="bar" color="var(--food)" unit="kcal" zero points={h.days.map((d) => ({ date: d.date, value: d.balance }))} height={150} />
        <p className="mt-2 text-[12px] leading-snug text-ink-3">Logged intake minus Fitbit's expenditure estimate, only on days you marked complete (and that are over). Wearable expenditure often errs by 20–40 % for individuals, and labels may differ from what you ate, so treat this as a rough direction, not a measurement.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-hairline pt-3 text-[13px]">
          <div><div className="text-[12px] font-semibold text-ink-3">Last 7 days · intake</div><div className="num text-[17px] font-semibold">{k(h.week.average.values.kcal)} kcal</div><div className="text-[11px] text-ink-3">{h.week.complete} of 7 complete</div></div>
          <div><div className="text-[12px] font-semibold text-ink-3">Last 7 days · protein</div><div className="num text-[17px] font-semibold">{g(h.week.average.values.protein)}</div><div className="text-[11px] text-ink-3">per complete day</div></div>
          <div><div className="text-[12px] font-semibold text-ink-3">Last 7 days · est. balance</div><div className="num text-[17px] font-semibold">{signed(h.week.balance.mean, "kcal")}</div><div className="text-[11px] text-ink-3">{h.week.balance.mean === null ? `needs ${h.week.balance.need} days (${h.week.balance.have})` : `per day, ${h.week.balance.have} days`}</div></div>
        </div>
      </Glass>

      <SectionHeader href="/weight">Weight trend</SectionHeader>
      <Glass className="p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
          {h.weight.phase && <Badge tone="info">{PHASE_LABEL[h.weight.phase.kind]} · {h.weight.phase.name}</Badge>}
          <span className="text-ink-2">Observed rate <span className="num font-semibold">{signed(h.weight.rateKgWeek, "kg/week", 2)}</span>{h.weight.phase?.targetRateKgWeek != null ? ` (your target ${signed(h.weight.phase.targetRateKgWeek, "kg/week", 2)})` : ""}</span>
        </div>
        <TrendChart label="Weight trend" color="var(--body)" unit="kg" decimals={1} points={h.days.map((d) => ({ date: d.date, value: d.trendKg }))} height={140} />
        <p className="mt-2 text-[12px] text-ink-3">The smoothed trend (weight-trend@2), on its own scale. Day-to-day weight moves with water and food; it is not fat change. Compare the weekly rate with your average intake over the same weeks.</p>
      </Glass>

      <details className="mt-4">
        <summary className="pressable cursor-pointer px-1 text-[14px] font-semibold text-ink-2">Daily table</summary>
        <Glass className="mt-2 overflow-x-auto p-2">
          <table className="num w-full text-[12px]">
            <thead><tr className="text-left text-ink-3"><th className="p-1.5">Day</th><th className="p-1.5 text-right">kcal</th><th className="p-1.5 text-right">P</th><th className="p-1.5 text-right">C</th><th className="p-1.5 text-right">F</th><th className="p-1.5 text-right">Fitbit est.</th><th className="p-1.5">Log</th></tr></thead>
            <tbody>
              {[...h.days].reverse().map((d) => (
                <tr key={d.date} className="border-t border-hairline">
                  <td className="p-1.5">{dayFmt.format(Date.parse(`${d.date}T12:00:00Z`))}</td>
                  <td className="p-1.5 text-right">{d.count ? k(d.kcal) : "—"}</td><td className="p-1.5 text-right">{d.count ? g(d.protein) : "—"}</td>
                  <td className="p-1.5 text-right">{d.count ? g(d.carbs) : "—"}</td><td className="p-1.5 text-right">{d.count ? g(d.fat) : "—"}</td>
                  <td className="p-1.5 text-right">{k(d.expenditure)}</td>
                  <td className={cx("p-1.5", !d.count && "text-ink-3")}>{d.count ? (d.complete ? "complete" : "partial?") : "not logged"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Glass>
      </details>
    </Page>
  );
}

function Tile({ k: key, v, u, s }: { k: string; v: string; u: string; s: string }) {
  return <Glass className="p-3"><div className="text-[12px] font-semibold text-ink-3">{key}</div><div className={cx("num mt-1 text-[18px] font-bold", v.startsWith("—") && "text-ink-4")}>{v}<span className="ml-1 text-[11px] font-medium text-ink-3">{v.startsWith("—") ? "" : u}</span></div><div className="mt-0.5 text-[11px] leading-snug text-ink-3">{s}</div></Glass>;
}
