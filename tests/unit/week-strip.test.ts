import { describe, expect, it } from "vitest";
import { ALL_ON, PRESETS } from "@/lib/features";
import { availableIndicators, resolveIndicator, shiftDays, weekOf } from "@/lib/week-strip";

describe("week strip", () => {
  it("is Monday to Sunday around the day, across month and year ends", () => {
    expect(weekOf("2026-12-02")).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(weekOf("2027-01-03")[0]).toBe("2026-12-28"); // a Sunday belongs to the week that started on Monday
    expect(weekOf("2026-11-30")[0]).toBe("2026-11-30");
    expect(shiftDays("2026-12-02", -7)).toBe("2026-11-25");
  });
  it("offers only indicators for parts that are on, and falls back when a choice is no longer available", () => {
    expect(availableIndicators(ALL_ON)).toEqual(["calories", "protein", "weighed"]);
    expect(resolveIndicator(null, ALL_ON)).toBe("calories");
    expect(resolveIndicator("protein", ALL_ON)).toBe("protein");
    const noFood = { ...ALL_ON, nutrition: false, routines: false };
    expect(resolveIndicator("protein", noFood)).toBe("weighed");
    expect(resolveIndicator("calories", { ...noFood, weight: false })).toBeNull();
    expect(resolveIndicator("bogus", PRESETS.nutrition.on)).toBe("calories");
  });
});
