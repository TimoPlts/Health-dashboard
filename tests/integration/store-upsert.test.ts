import { describe, expect, it } from "vitest";
import { openDatabase, type DB } from "@/server/db/client";
import * as t from "@/server/db/schema";
import { resolveSourceId, writeBatch } from "@/server/store";
import { emptyBatch, type NormalizedBatch, type SourceDescriptor } from "@/server/providers/google/normalize";

// FICTIONAL data only. store-upsert@2 must leave exactly the rows the previous Drizzle upserts (v0.9.1) left.
const band: SourceDescriptor = { provider: "google", platform: "FITBIT", deviceName: "Band (fictional)" };
const phone: SourceDescriptor = { provider: "google", platform: "GOOGLE_FIT", deviceName: "Phone (fictional)" };

/** The previous implementation of the three high-volume upserts, verbatim (sources resolved the same way). */
function previousWrite(db: DB, batch: NormalizedBatch, rawPageId: number | null) {
  const ids = new Map<string, number>();
  const src = (x: SourceDescriptor) => resolveSourceId(db, x, ids);
  db.transaction((tx) => {
    const d = tx as unknown as DB;
    for (const r of batch.hr) {
      d.insert(t.heartRateSamples).values({ sourceId: src(r.source), tMs: r.tMs, utcOffsetS: r.utcOffsetS, bpm: r.bpm, motion: r.motion, rawPageId })
        .onConflictDoUpdate({ target: [t.heartRateSamples.sourceId, t.heartRateSamples.tMs], set: { bpm: r.bpm, motion: r.motion, utcOffsetS: r.utcOffsetS, rawPageId } }).run();
    }
    for (const r of batch.obs) {
      d.insert(t.observations).values({ dataType: r.dataType, sourceId: src(r.source), startMs: r.startMs, endMs: r.endMs, variant: r.variant, utcOffsetS: r.utcOffsetS, value: r.value, unit: r.unit, attrs: r.attrs, recordName: r.recordName, rawPageId })
        .onConflictDoUpdate({
          target: [t.observations.dataType, t.observations.sourceId, t.observations.startMs, t.observations.endMs, t.observations.variant],
          set: { value: r.value, unit: r.unit, attrs: r.attrs, utcOffsetS: r.utcOffsetS, recordName: r.recordName, rawPageId },
        }).run();
    }
    for (const r of batch.daily) {
      d.insert(t.dailyMetrics).values({ metric: r.metric, date: r.date, sourceId: src(r.source), value: r.value, unit: r.unit, attrs: r.attrs, rawPageId })
        .onConflictDoUpdate({ target: [t.dailyMetrics.metric, t.dailyMetrics.date, t.dailyMetrics.sourceId], set: { value: r.value, unit: r.unit, attrs: r.attrs, rawPageId } }).run();
    }
  });
}

const dump = (db: DB) => ({
  hr: db.$client.prepare("select s.platform, h.t_ms, h.utc_offset_s, h.bpm, h.motion, h.raw_page_id from heart_rate_samples h join sources s on s.id = h.source_id order by 1, 2").all(),
  obs: db.$client.prepare("select s.platform, o.data_type, o.start_ms, o.end_ms, o.variant, o.utc_offset_s, o.value, o.unit, o.attrs, o.record_name, o.raw_page_id from observations o join sources s on s.id = o.source_id order by 1, 2, 3, 4, 5").all(),
  daily: db.$client.prepare("select s.platform, d.metric, d.date, d.value, d.unit, d.attrs, d.raw_page_id from daily_metrics d join sources s on s.id = d.source_id order by 1, 2, 3").all(),
});

/** Batches that exercise insert, full update, update with omitted (undefined) fields, explicit nulls and JSON. */
function batches(): [NormalizedBatch, number | null][] {
  const a = emptyBatch();
  a.hr.push({ source: band, tMs: 1_000, utcOffsetS: 3600, bpm: 61, motion: "SEDENTARY" }, { source: phone, tMs: 1_000, utcOffsetS: null, bpm: 70, motion: null });
  a.obs.push(
    { source: band, dataType: "steps", startMs: 0, endMs: 60_000, variant: "", utcOffsetS: 3600, value: 12, unit: "count", attrs: { a: 1, nested: { b: [1, 2] } }, recordName: "r1" },
    { source: band, dataType: "weight", startMs: 5_000, endMs: 5_000, variant: "", utcOffsetS: 3600, value: 80.25, unit: "kg" },
  );
  a.daily.push({ source: band, metric: "resting_hr", date: "2026-03-01", value: 54, unit: "bpm", attrs: { q: "x" } }, { source: phone, metric: "steps", date: "2026-03-01", value: 9000, unit: "count" });
  const b = emptyBatch(); // updates: new values, omitted attrs/recordName (kept), explicit null attrs (cleared)
  b.hr.push({ source: band, tMs: 1_000, utcOffsetS: 7200, bpm: 63, motion: null });
  b.obs.push(
    { source: band, dataType: "steps", startMs: 0, endMs: 60_000, variant: "", utcOffsetS: 3600, value: 15, unit: "count" },
    { source: band, dataType: "weight", startMs: 5_000, endMs: 5_000, variant: "", utcOffsetS: 3600, value: 80.5, unit: "kg", attrs: { fat: 18.2 }, recordName: "r2" },
  );
  b.daily.push({ source: band, metric: "resting_hr", date: "2026-03-01", value: 55, unit: "bpm", attrs: null as unknown as undefined }, { source: phone, metric: "steps", date: "2026-03-01", value: 9100, unit: "count", attrs: { s: true } });
  return [[a, 7], [b, null]];
}

describe("writeBatch upserts (store-upsert@2)", () => {
  it("leaves exactly the rows the previous Drizzle upserts left", () => {
    const now = openDatabase(":memory:"), before = openDatabase(":memory:");
    for (const [b, raw] of batches()) { writeBatch(now, b, raw); previousWrite(before, b, raw); }
    const x = dump(now), y = dump(before);
    expect(x).toEqual(y);
    expect(x.hr).toHaveLength(2); expect(x.obs).toHaveLength(2); expect(x.daily).toHaveLength(2);
    // spot checks of the semantics themselves
    const steps = x.obs.find((r) => (r as { data_type: string }).data_type === "steps") as Record<string, unknown>;
    expect(steps.value).toBe(15); expect(steps.attrs).toBe(JSON.stringify({ a: 1, nested: { b: [1, 2] } })); expect(steps.record_name).toBe("r1");
    expect((x.daily.find((r) => (r as { metric: string }).metric === "resting_hr") as Record<string, unknown>).attrs).toBeNull();
  });
  it("is idempotent and still works after the connection's statements are cached", () => {
    const db = openDatabase(":memory:");
    for (let i = 0; i < 3; i++) for (const [b, raw] of batches()) writeBatch(db, b, raw);
    const other = openDatabase(":memory:"); // a second connection gets its own statements
    for (const [b, raw] of batches()) writeBatch(other, b, raw);
    expect(dump(db)).toEqual(dump(other));
  });
});
