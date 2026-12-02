import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import { featureState, saveFeatures } from "@/server/features";
import { getSettings } from "@/server/settings";
import { logMorningWeight } from "@/server/weight";
import { weightView } from "@/server/analytics/weight";

// FICTIONAL data.
const TODAY = "2026-03-18", NOW = Date.parse("2026-03-18T08:00:00Z"), TZ = "Europe/Brussels";

describe("feature choices (features@1)", () => {
  it("an existing installation is untouched until someone chooses", () => {
    const db = openDatabase(":memory:");
    expect(featureState(db)).toMatchObject({ configured: false, mode: "health", tabs: ["today", "health", "training", "nutrition", "progress"] });
    expect(getSettings(db).features).toBeNull();
  });
  it("presets and single changes are saved and read back; impossible combinations are corrected", () => {
    const db = openDatabase(":memory:");
    expect(saveFeatures(db, { mode: "nutrition" })).toMatchObject({ configured: true, mode: "nutrition", tabs: ["today", "nutrition", "weight", "progress"] });
    expect(saveFeatures(db, { on: { journal: true } }).mode).toBe("custom");
    expect(saveFeatures(db, { on: { nutrition: false } }).on.routines).toBe(false);
  });
  it("turning a part off and on never deletes or hides its data", () => {
    const db = openDatabase(":memory:");
    expect(logMorningWeight(db, { date: TODAY, kg: 71.2, today: TODAY, nowMs: NOW, tz: TZ, fbOffsetS: 3600 })).toMatchObject({ ok: true });
    saveFeatures(db, { on: { weight: false } });
    expect(featureState(db).on.weight).toBe(false);
    saveFeatures(db, { on: { weight: true } });
    expect(weightView(db, TODAY, 3600, TZ, "30d").latest?.kg).toBe(71.2);
  });
});
