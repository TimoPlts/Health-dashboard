/**
 * Runs Baseline's shared core (src/lib, unchanged from main) on FICTIONAL inputs. CI runs this same function in Node
 * to produce core-expected.json; the app runs it in the iPhone's WebView (JavaScriptCore, iOS Intl/time-zone data)
 * and compares. Equal results mean the calculations can move to the phone as they are.
 */
import { parseBarcode } from "../../src/lib/nutrition/barcode";
import { EMPTY_NUTRIENTS, energyFromMacros, nutrientProblems, sumNutrients } from "../../src/lib/nutrition/nutrients";
import { computeRecipe, energyBalanceDays } from "../../src/lib/nutrition/diary";
import { normaliseOff } from "../../src/lib/nutrition/off";
import { weightTrend } from "../../src/lib/metrics/weight";
import { personalRange } from "../../src/lib/metrics/personal-range";
import { hourTicks } from "../../src/lib/metrics/timeline";
import { sleepScore } from "../../src/lib/metrics/sleep";
import { acwr } from "../../src/lib/metrics/load";
import { civilDayBounds, offsetMs, zonedInstant } from "../../src/lib/time";

const round = (v: unknown): unknown =>
  typeof v === "number" ? Math.round(v * 1e6) / 1e6 : Array.isArray(v) ? v.map(round) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round(x)])) : v;

export function runCoreChecks(): Record<string, unknown> {
  const tz = "Europe/Brussels";
  const n = (o: Partial<typeof EMPTY_NUTRIENTS>) => ({ ...EMPTY_NUTRIENTS, ...o });
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 2, 1 + i)).toISOString().slice(0, 10));
  const [s0, s1] = civilDayBounds("2026-03-29", tz), [f0, f1] = civilDayBounds("2026-10-25", tz);
  const out = {
    barcodes: ["0000000001014", "042100005264", "2123456012507", "5400000000000"].map((c) => parseBarcode(c)),
    nutrients: {
      sum: sumNutrients([n({ kcal: 100, protein: 5 }), n({ kcal: 50 }), n({})]),
      atwater: energyFromMacros(n({ protein: 10, carbs: 20, fat: 5, fibre: 3 })),
      problems: nutrientProblems(n({ kcal: 50, protein: 10, carbs: 20, fat: 5, sugars: 30 })),
    },
    recipe: computeRecipe([
      { name: "rice", basis: "100g", per: n({ kcal: 350, protein: 7, carbs: 78, fat: 1 }), quantity: 200, unit: "g", servingAmount: null },
      { name: "chicken", basis: "100g", per: n({ kcal: 110, protein: 23, carbs: 0, fat: 2 }), quantity: 400, unit: "g", servingAmount: null },
    ], { cookedGrams: 1000, servings: 4 }),
    balance: energyBalanceDays(days.slice(0, 6).map((date, i) => ({ date, complete: i !== 2, totals: sumNutrients([n({ kcal: 2000 + i * 50 })]) })), new Map(days.slice(0, 6).map((d) => [d, 2400])), "2026-03-07"),
    off: normaliseOff({ status: 1, product: { code: "0000000001014", product_name: " Demo‮ skyr ", nutriments: { "energy-kj_100g": 263.6, proteins_100g: "11,0", fat_100g: 0.2, carbohydrates_100g: 4 }, quantity: "450 g", image_front_small_url: "https://evil.example/x.jpg" } }, "x"),
    weightTrend: weightTrend(days.map((date, i) => ({ date, weightKg: 80 - i * 0.05 + (i % 3) * 0.3 }))).slice(-3),
    range: personalRange(days.map((_, i) => 50 + (i % 7)), "log"),
    sleepScore: sleepScore({ minutesAsleep: 412, efficiencyPct: 91, deepMin: 70, remMin: 95, needMin: 480 }),
    acwr: acwr(days.map((_, i) => (i % 2 ? 40 + i : null))),
    time: {
      springDayHours: (s1 - s0) / 3.6e6, autumnDayHours: (f1 - f0) / 3.6e6,
      zoned: zonedInstant("2026-03-29", 7, 0, tz), offsetJuly: offsetMs(Date.UTC(2026, 6, 1), tz),
      ticksSpring: hourTicks(s0, s1, (t) => offsetMs(t, tz)).map((x) => x.hour).join(","),
      kolkata: civilDayBounds("2026-03-29", "Asia/Kolkata"), newYork: civilDayBounds("2026-11-01", "America/New_York"),
    },
  };
  return round(JSON.parse(JSON.stringify(out))) as Record<string, unknown>;
}
