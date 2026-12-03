import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import { weekStripView } from "@/server/week-strip";
import { setSetting } from "@/server/settings";
import { logMorningWeight } from "@/server/weight";
import { ALL_ON } from "@/lib/features";

// FICTIONAL data.
const TODAY = "2026-12-02", NOW = Date.parse("2026-12-02T08:00:00Z"), TZ = "Europe/Brussels";

describe("week strip read model", () => {
  it("never invents values: no food logged = no ring; future days have nothing", () => {
    const db = openDatabase(":memory:");
    const w = weekStripView(db, TODAY, TODAY, 3600, ALL_ON);
    expect(w.indicator).toBe("calories");
    expect(w.days.map((d) => d.fraction)).toEqual([null, null, null, null, null, null, null]);
    expect(w.days.filter((d) => d.future).map((d) => d.date)).toEqual(["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(w.next).toBeNull();
    expect(w.prev).toBe("2026-11-25");
  });
  it("shows weigh-ins as dots when chosen, and allows planning ahead where asked", () => {
    const db = openDatabase(":memory:");
    expect(logMorningWeight(db, { date: TODAY, kg: 71.2, today: TODAY, nowMs: NOW, tz: TZ, fbOffsetS: 3600 })).toMatchObject({ ok: true });
    setSetting(db, "weekStrip", "weighed");
    const w = weekStripView(db, TODAY, TODAY, 3600, ALL_ON, "2026-12-16");
    expect(w.days.filter((d) => d.dot).map((d) => d.date)).toEqual([TODAY]);
    expect(w.days.some((d) => d.future)).toBe(false); // within the planning horizon
    expect(w.next).toBe("2026-12-09");
  });
});
