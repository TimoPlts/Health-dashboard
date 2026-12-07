import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Ring } from "@/ui/charts/Ring";
import { arcPath } from "@/ui/food/ProgressRing";

/**
 * rc.12 score rings (recovery, sleep, goals, cardio): solid track + one continuous arc, never dashed or dotted, filled
 * exactly by value ÷ max, the neutral track alone without data or while calibrating. FICTIONAL values.
 */
const ring = (value: number | null, max = 100) => renderToStaticMarkup(createElement(Ring, { value, max, color: "var(--recovery)", size: 92, stroke: 9, label: "Recovery test" }));
const fraction = (html: string) => { const m = html.match(/data-fraction="([\d.]+)"/); return m ? Number(m[1]) : null; };

describe("score rings (rc.12)", () => {
  it("never uses a dash pattern, dash offset or draw-in animation", () => {
    for (const v of [null, 0, 1, 25, 50, 75, 99, 100, 140]) {
      const html = ring(v);
      expect(html).not.toMatch(/dasharray|dashoffset|ring-arc|animation|transition/i);
    }
  });
  it("fills exactly value ÷ max, clockwise from 12 o'clock", () => {
    for (const v of [1, 25, 50, 75, 99]) {
      const html = ring(v);
      expect(fraction(html)).toBeCloseTo(v / 100, 3);
      expect(html).toContain(`d="${arcPath(46, 41.5, v / 100)}"`);
    }
  });
  it("is a complete circle at 100 % and above, the same as the nutrition rings", () => {
    for (const v of [100, 140]) {
      const html = ring(v);
      expect(fraction(html)).toBe(1);
      expect(html).not.toContain("<path");
    }
    expect(fraction(ring(0.7, 1))).toBeCloseTo(0.7, 3); // goals use max 1
  });
  it("no data, calibrating or zero: only the smooth neutral track", () => {
    for (const v of [null, 0, Number.NaN]) {
      const html = ring(v);
      expect(fraction(html)).toBeNull();
      expect(html.match(/<circle/g)).toHaveLength(1);
      expect(html).toContain('stroke="var(--track)"');
    }
  });
});
