import { describe, expect, it } from "vitest";
import { ALL_ON, PRESETS, effectiveFlags, featureForPath, modeOf, normaliseFeatureSettings, normalizeFlags, presetFor, tabsFor } from "@/lib/features";

describe("features@1", () => {
  it("not configured (existing installations, Windows) means everything on, as before", () => {
    expect(effectiveFlags(null)).toEqual(ALL_ON);
    expect(tabsFor(ALL_ON)).toEqual(["today", "health", "training", "nutrition", "progress"]);
  });
  it("presets give the suggested navigation", () => {
    expect(tabsFor(presetFor("health").on)).toEqual(["today", "health", "training", "nutrition", "progress"]);
    expect(tabsFor(presetFor("nutrition").on)).toEqual(["today", "nutrition", "weight", "progress"]);
    expect(tabsFor(presetFor("lifestyle").on)).toEqual(["today", "training", "nutrition", "progress"]);
  });
  it("never more than five tabs, never an empty one; Today and Progress always", () => {
    for (let bits = 0; bits < 512; bits++) {
      const on = normalizeFlags(Object.fromEntries(["wearable", "training", "nutrition", "routines", "supplements", "hydration", "weight", "journal", "goals"].map((k, i) => [k, !!(bits & (1 << i))])));
      const t = tabsFor(on);
      expect(t.length).toBeLessThanOrEqual(5);
      expect(t[0]).toBe("today"); expect(t.at(-1)).toBe("progress");
      if (t.includes("health")) expect(on.wearable).toBe(true);
      if (t.includes("weight")) expect(on.weight).toBe(true);
    }
  });
  it("corrects impossible combinations: routines need nutrition; everything else stands alone", () => {
    expect(normalizeFlags({ ...ALL_ON, nutrition: false }).routines).toBe(false);
    const solo = normalizeFlags({ ...Object.fromEntries(Object.keys(ALL_ON).map((k) => [k, false])), supplements: true, hydration: true, training: true });
    expect([solo.supplements, solo.hydration, solo.training, solo.wearable]).toEqual([true, true, true, false]);
  });
  it("names the mode that matches, else custom", () => {
    expect(modeOf(PRESETS.nutrition.on)).toBe("nutrition");
    expect(modeOf({ ...PRESETS.nutrition.on, journal: true })).toBe("custom");
  });
  it("maps pages to the part they belong to (longest prefix)", () => {
    expect(featureForPath("/sleep?date=2026-01-01")).toBe("wearable");
    expect(featureForPath("/training/plan")).toBe("training");
    expect(featureForPath("/nutrition/routines/abc")).toBe("routines");
    expect(featureForPath("/nutrition/supplements")).toBe("supplements");
    expect(featureForPath("/nutrition/foods")).toBe("nutrition");
    expect(featureForPath("/")).toBeNull();
    expect(featureForPath("/calendar")).toBeNull();
    expect(featureForPath("/settings")).toBeNull();
  });
  it("validates stored values; anything malformed is 'not configured'", () => {
    expect(normaliseFeatureSettings(null)).toBeNull();
    expect(normaliseFeatureSettings({ mode: "x" })).toBeNull();
    expect(normaliseFeatureSettings({ mode: "nutrition", on: { ...PRESETS.nutrition.on, bogus: true } })).toEqual({ mode: "nutrition", on: PRESETS.nutrition.on });
  });
});
