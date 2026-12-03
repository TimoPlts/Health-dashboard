import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DaySummary } from "@/ui/food/Summary";
import { EMPTY_NUTRIENTS, type Nutrients } from "@/lib/nutrition/nutrients";
import type { Targets } from "@/lib/nutrition/diary";

/**
 * rc.9 nutrition rings: solid track + solid arc only (never dashed or dotted), filled by eaten ÷ target, full and
 * named when over, only the neutral track without a target or with nothing eaten. FICTIONAL values.
 */
const none = Object.fromEntries(Object.keys(EMPTY_NUTRIENTS).map((k) => [k, 0])) as Record<keyof Nutrients, number>;
const totals = (v: Partial<Nutrients>, count = 1) => ({ values: { ...EMPTY_NUTRIENTS, ...v }, missing: none, count });
const T = (t: Partial<Targets>): Targets => ({ kcal: null, protein: null, carbs: null, fat: null, ...t } as Targets);
const render = (eaten: ReturnType<typeof totals>, targets: Targets) => {
  const remaining = targets.kcal !== null && eaten.values.kcal !== null ? targets.kcal - eaten.values.kcal : targets.kcal;
  return renderToStaticMarkup(createElement(DaySummary, { eaten, targets, remainingKcal: remaining }));
};
/** The arcs drawn, by ring label prefix → fraction (absent = only the track). */
const arcs = (html: string) => {
  const out: Record<string, number | null> = {};
  for (const m of html.matchAll(/role="img" aria-label="([A-Za-z]+): [^"]*"><svg[^>]*>(.*?)<\/svg>/g)) {
    const f = m[2]!.match(/data-fraction="([\d.]+)"/);
    out[m[1]!] = f ? Number(f[1]) : null;
  }
  return out;
};

describe("nutrition rings (rc.9)", () => {
  it("never draws a dashed or dotted track", () => {
    for (const html of [render(totals({ kcal: 900, protein: 50, carbs: 100, fat: 20 }), T({ kcal: 2000, protein: 150, carbs: 200, fat: 70 })), render(totals({}, 0), T({}))]) {
      expect(html).not.toMatch(/stroke-dasharray="\d+(\.\d+)? \d+(\.\d+)?"[^>]*stroke="var\(--track\)"/);
      for (const m of html.matchAll(/stroke-dasharray="([^"]+)"/g)) { const [a, b] = m[1]!.split(" ").map(Number); expect(a).toBeCloseTo(b!, 6); } // only the arc's full-length dash
      expect(html.match(/stroke="var\(--track\)"/g)).toHaveLength(4); // one solid track per ring
    }
  });

  it("fills each ring by eaten ÷ target", () => {
    const a = arcs(render(totals({ kcal: 1000, protein: 75, carbs: 50, fat: 35 }), T({ kcal: 2000, protein: 150, carbs: 200, fat: 70 })));
    expect(a).toEqual({ Calories: 0.5, Protein: 0.5, Carbs: 0.25, Fat: 0.5 });
  });

  it("over target: a full ring and the excess in text", () => {
    const html = render(totals({ kcal: 2300, protein: 180, carbs: 100, fat: 20 }), T({ kcal: 2000, protein: 150, carbs: 200, fat: 70 }));
    expect(arcs(html)).toMatchObject({ Calories: 1, Protein: 1 });
    expect(html).toContain("kcal over");
    expect(html).toContain("30 g over");
    expect(html).toContain("var(--warn)"); // calories over: the warning colour
  });

  it("no targets: only the neutral track, 'No target', and what was eaten", () => {
    const html = render(totals({ kcal: 1200, protein: 60, carbs: 150, fat: 40 }), T({}));
    expect(arcs(html)).toEqual({ Calories: null, Protein: null, Carbs: null, Fat: null });
    expect(html.match(/No target/g)!.length).toBeGreaterThanOrEqual(4);
    expect(html).toContain("kcal eaten");
    expect(html).toContain("Calories: 1,200 kcal eaten, no target set");
  });

  it("zero eaten with targets: empty track (no dot), everything left", () => {
    const html = render(totals({ kcal: 0, protein: 0, carbs: 0, fat: 0 }), T({ kcal: 2000, protein: 150, carbs: 200, fat: 70 }));
    expect(arcs(html)).toEqual({ Calories: null, Protein: null, Carbs: null, Fat: null });
    expect(html).toContain("kcal left");
    expect(html).toContain("150 g left");
  });

  it("nothing logged with a target: the whole target is left, nothing invented as eaten", () => {
    const html = render(totals({}, 0), T({ kcal: 2000, protein: 150 }));
    expect(html).toContain("Nothing logged · target 2,000");
    expect(html).toMatch(/>2,000<\/div>/); // calories left = the target
    expect(arcs(html).Calories).toBeNull();
  });
});
