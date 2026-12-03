import { ctx } from "@/server/views";
import { nutritionDay } from "@/server/analytics/nutrition";
import { Glass, LargeTitle, Page, SectionHeader } from "@/ui/kit";
import { ProgressRing, ringFraction } from "@/ui/food/ProgressRing";
import { ConicRing, DashAnimatedRing, DashStaticRing } from "@/ui/food/RingTestVariants";
import { gText, kcalText } from "@/ui/food/shared";

/**
 * TEMPORARY ring test (rc.10): fixed percentages with the production ring, the same values with other drawing
 * methods, and today's own values with the exact fraction the rings receive. Shown on this device only; nothing is
 * stored or sent. Remove once the owner has confirmed the rings on the iPhone.
 */
const STEPS = [0, 0.25, 0.5, 0.75, 0.99, 1, 1.25];
const pct = (f: number) => `${Math.round(f * 100)} %`;
const RINGS = [
  { key: "kcal", label: "Calories", color: "var(--ink)", size: 104, stroke: 9 },
  { key: "protein", label: "Protein", color: "var(--protein)", size: 52, stroke: 6 },
  { key: "carbs", label: "Carbs", color: "var(--carbs)", size: 52, stroke: 6 },
  { key: "fat", label: "Fat", color: "var(--fat)", size: 52, stroke: 6 },
] as const;

export default async function RingTestPage() {
  const c = ctx();
  const v = nutritionDay(c.db, c.today, c.today, c.tz, c.fb);
  return (
    <Page>
      <LargeTitle title="Ring test" eyebrow="Temporary" back={{ href: "/settings", label: "Settings" }} />
      <p className="px-1 text-[13px] text-ink-2">Each ring should be filled by exactly the percentage on its left, clockwise from the top. 100 % and 125 % are a complete circle without a gap.</p>

      <SectionHeader>Baseline&apos;s rings (as on Today and Nutrition)</SectionHeader>
      <Glass className="p-3">
        <ul className="list">
          {STEPS.map((f) => (
            <li key={f} className="flex items-center gap-3 py-2">
              <span className="num w-12 shrink-0 text-[15px] font-semibold">{pct(f)}</span>
              <ProgressRing fraction={f} color={RINGS[0].color} size={RINGS[0].size} stroke={RINGS[0].stroke} label={`Calories ring at ${pct(f)}`} />
              <span className="grid flex-1 grid-cols-3 gap-1.5">
                {RINGS.slice(1).map((r) => <ProgressRing key={r.key} fraction={f} color={r.color} size={r.size} stroke={r.stroke} label={`${r.label} ring at ${pct(f)}`} fluid />)}
              </span>
            </li>
          ))}
        </ul>
      </Glass>

      <SectionHeader>Drawing methods compared</SectionHeader>
      <Glass className="p-3">
        <div className="grid grid-cols-[3rem_repeat(4,1fr)] items-center gap-y-2 text-center text-[11px] text-ink-3">
          <span /><span>New (rc.10)</span><span>rc.9</span><span>Dash, static</span><span>Conic</span>
          {[0.25, 0.75, 0.99, 1].map((f) => [
            <span key={`l${f}`} className="num text-left text-[15px] font-semibold text-ink">{pct(f)}</span>,
            <span key={`a${f}`} className="grid place-items-center"><ProgressRing fraction={f} color="var(--protein)" size={52} stroke={6} label={`New method at ${pct(f)}`} /></span>,
            <span key={`b${f}`} className="grid place-items-center"><DashAnimatedRing fraction={f} color="var(--protein)" size={52} stroke={6} /></span>,
            <span key={`c${f}`} className="grid place-items-center"><DashStaticRing fraction={f} color="var(--protein)" size={52} stroke={6} /></span>,
            <span key={`d${f}`} className="grid place-items-center"><ConicRing fraction={f} color="var(--protein)" size={52} stroke={6} /></span>,
          ])}
        </div>
      </Glass>

      <SectionHeader>Your values today</SectionHeader>
      <Glass className="p-3">
        <ul className="list">
          {RINGS.map((r) => {
            const eaten = v.eaten.values[r.key];
            const target = v.targets[r.key];
            const f = ringFraction(eaten, target);
            const unit = r.key === "kcal" ? "kcal" : "g";
            const fmt = (x: number | null) => (x === null ? "—" : r.key === "kcal" ? kcalText(x) : gText(x));
            return (
              <li key={r.key} className="flex items-center gap-3 py-2">
                <ProgressRing fraction={f} color={r.color} size={52} stroke={6} label={`${r.label} today`} />
                <span className="num min-w-0 flex-1 text-[13px] leading-snug">
                  <span className="block font-semibold">{r.label}</span>
                  <span className="block text-ink-2">eaten {fmt(eaten)} {unit} · target {target === null ? "none" : `${fmt(target)} ${unit}`}</span>
                  <span className="block text-ink-3">ring receives {f === null ? "no value (no target)" : `${f.toFixed(3)} → draws ${pct(Math.min(1, f))}`}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </Glass>
      <p className="mt-3 px-1 text-[12px] text-ink-3">{v.eaten.count} entries counted today. Log, edit or delete food, then come back: the values and rings here follow straight away.</p>
    </Page>
  );
}
