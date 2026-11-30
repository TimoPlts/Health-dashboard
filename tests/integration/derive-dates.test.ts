import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { openDatabase, type DB } from "@/server/db/client";
import { writeBatch } from "@/server/store";
import { emptyBatch, type SourceDescriptor } from "@/server/providers/google/normalize";
import { datesNeedingDerive } from "@/server/analytics/derive";
import { dateRange, shiftDate } from "@/server/analytics/series";

// FICTIONAL data only. derive-dates@2 must return exactly what the previous full-scan query returned.
const FB = 3600;
const band: SourceDescriptor = { provider: "google", platform: "FITBIT", deviceName: "Band (fictional)" };
let db: DB;
beforeEach(() => { db = openDatabase(":memory:"); });

/** The previous implementation (v0.9.1): civil date of every sample. */
function previous(today: string, recentDays: number, fb: number) {
  const have = new Set((db.all(sql`select distinct date from derived_daily where metric = 'hr_worn_min'`) as { date: string }[]).map((r) => r.date));
  const withHr = (db.all(sql.raw(`select distinct date((t_ms + coalesce(utc_offset_s, ${fb}) * 1000) / 1000, 'unixepoch') as date from heart_rate_samples`)) as { date: string }[]).map((r) => r.date);
  return [...new Set([...withHr.filter((d) => !have.has(d)), ...dateRange(shiftDate(today, -recentDays + 1), today)])].sort();
}
const hr = (iso: string, offsetS: number | null) => {
  const b = emptyBatch();
  b.hr.push({ source: band, tMs: Date.parse(iso), utcOffsetS: offsetS, bpm: 60, motion: null });
  writeBatch(db, b, null);
};
const derived = (date: string) => db.$client.prepare("insert into derived_daily (metric, date, value, version, computed_at) values ('hr_worn_min', ?, 1, 'v', 0)").run(date);

describe("datesNeedingDerive (derive-dates@2)", () => {
  it("matches the full scan across midnight, DST, foreign offsets, missing offsets and empty days", () => {
    hr("2026-03-01T22:59:59.999Z", 3600);  // 23:59:59.999 local → 2026-03-01
    hr("2026-03-01T23:00:00.000Z", 3600);  // 00:00 local → 2026-03-02
    hr("2026-03-29T00:30:00Z", 7200);      // after the spring DST change
    hr("2026-03-10T13:00:00Z", -36000);    // UTC−10 (travel): 03:00 local on 2026-03-10
    hr("2026-03-10T11:30:00Z", 50400);     // UTC+14: 01:30 local on 2026-03-11
    hr("2026-03-15T23:30:00Z", null);      // no offset: the fallback (UTC+1) applies → 2026-03-16
    hr("2026-03-20T12:00:00Z", 3600);      // a lone day between empty days
    for (const today of ["2026-03-20", "2026-04-02"]) {
      expect(datesNeedingDerive(db, today, 3, FB)).toEqual(previous(today, 3, FB));
    }
    derived("2026-03-02"); derived("2026-03-11");
    expect(datesNeedingDerive(db, "2026-04-02", 3, FB)).toEqual(previous("2026-04-02", 3, FB));
    expect(datesNeedingDerive(db, "2026-04-02", 3, FB)).not.toContain("2026-03-02");
    // A different fallback offset moves the offset-less sample: still identical.
    expect(datesNeedingDerive(db, "2026-04-02", 3, 0)).toEqual(previous("2026-04-02", 3, 0));
  });
  it("an empty database returns only the recent days, as before", () => {
    expect(datesNeedingDerive(db, "2026-03-20", 3, FB)).toEqual(["2026-03-18", "2026-03-19", "2026-03-20"]);
    expect(datesNeedingDerive(db, "2026-03-20", 3, FB)).toEqual(previous("2026-03-20", 3, FB));
  });
});

describe("earliestDataDate (index-only boundary query)", () => {
  /** The previous implementation (v0.9.1). */
  const previous = (fb: number) => (db.get(sql.raw(`select min(d) as d from (
    select min(date) as d from daily_metrics union all
    select date((min(t_ms) + ${fb} * 1000) / 1000, 'unixepoch') from heart_rate_samples union all
    select date((min(start_ms) + ${fb} * 1000) / 1000, 'unixepoch') from observations)`)) as { d: string | null }).d ?? null;
  const obs = (dataType: string, iso: string) => {
    const b = emptyBatch();
    b.obs.push({ source: band, dataType, startMs: Date.parse(iso), endMs: Date.parse(iso), variant: "", utcOffsetS: 3600, value: 1, unit: "count" });
    writeBatch(db, b, null);
  };
  it("matches the previous query: empty, observations only, several types, heart rate earliest", async () => {
    const { earliestDataDate } = await import("@/server/views");
    expect(earliestDataDate(db, FB)).toBeNull();
    expect(previous(FB)).toBeNull();
    obs("steps", "2026-03-05T10:00:00Z");
    obs("weight", "2026-02-20T23:30:00Z"); // 00:30 local on 2026-02-21 with the fallback offset
    obs("oxygen-saturation", "2026-03-01T08:00:00Z");
    expect(earliestDataDate(db, FB)).toBe(previous(FB));
    expect(earliestDataDate(db, FB)).toBe("2026-02-21");
    hr("2026-02-10T12:00:00Z", 3600);
    expect(earliestDataDate(db, FB)).toBe(previous(FB));
    expect(earliestDataDate(db, 0)).toBe(previous(0));
  });
});
