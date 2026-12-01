import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase, type DB } from "@/server/db/client";
import { writeBatch } from "@/server/store";
import { emptyBatch, type SourceDescriptor } from "@/server/providers/google/normalize";
import { runAllViews } from "@/server/analytics/all-views";
import { dataQuality } from "@/server/analytics/data-quality";
import { intervalSumSeries, intervalVariantSeries, nightSeries } from "@/server/analytics/series";
import { metricSeries } from "@/server/analytics/values";
import { METRIC_BY_ID } from "@/server/analytics/registry";
import { todayView } from "@/server/views";
import { weightData, addManualWeight } from "@/server/weight";
import { nutritionDay, nutritionHistory } from "@/server/analytics/nutrition";
import { createCustomFood } from "@/server/food/library";
import { logFood, setDayComplete } from "@/server/food/diary";
import { EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";
import { civilDayBounds, zonedInstant } from "@/lib/time";

// Windows-only plumbing (database files, drizzle's file migrator, file backups): skipped in the PWA parity run.
const WINDOWS_ONLY = !!process.env.BASELINE_PWA_PARITY;

// 0.8.1 validation (validation@1): every page read model on adversarial FICTIONAL databases. No real data, no network.
const TZ = "Europe/Brussels";
const band: SourceDescriptor = { provider: "google", platform: "FITBIT", recordingMethod: "PASSIVELY_MEASURED", deviceName: "Test band (fictional)" };
const rec: SourceDescriptor = { provider: "google", platform: "RECONCILED" };
const phone: SourceDescriptor = { provider: "google", platform: "ANDROID", deviceName: "Test phone (fictional)" };
const scale: SourceDescriptor = { provider: "google", platform: "FITBIT", deviceName: "Test scale (fictional)" };
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const offsetOf = (date: string) => zonedInstant(date, 12, 0, TZ).offsetS;

let db: DB, home: string;
beforeEach(() => { db = openDatabase(":memory:"); home = mkdtempSync(path.join(os.tmpdir(), "baseline-validation-")); });
afterEach(() => rmSync(home, { recursive: true, force: true }));

const expectAllViewsOk = (d: DB, today: string) => {
  const r = runAllViews(d, today, offsetOf(today), TZ);
  expect(r.length).toBeGreaterThan(100);
  expect(r.filter((x) => x.error).map((x) => `${x.name}: ${x.error}`)).toEqual([]);
};

describe("empty database (first start, or after delete-all)", () => {
  it("every read model renders and reports missing as null, never 0", () => {
    const today = "2026-03-20";
    expectAllViewsOk(db, today);
    const v = todayView(today, { db, tz: TZ, fb: offsetOf(today), today });
    expect(v.activity.steps).toBeNull();
    expect(v.vitals.every((x) => x.value === null)).toBe(true);
    expect(weightData(db, 3600).daily).toEqual([]);
    expect(nutritionDay(db, today, today, TZ, 3600).eaten.values.kcal).toBeNull();
    expect(nutritionHistory(db, today, 3600, "30d").average.days).toBe(0);
  });
});

describe("incomplete Fitbit data", () => {
  it("gaps, partial days, a night without stages or summary, lone samples: no errors, gaps stay missing", () => {
    const today = "2026-03-20";
    const b = emptyBatch();
    // Heart rate on two days only, with a 6-hour off-wrist gap on one of them.
    for (const date of [shift(today, -5), shift(today, -2)]) {
      const [d0] = civilDayBounds(date, TZ);
      for (let t = d0; t < d0 + 86_400_000; t += 60_000) {
        if (date === shift(today, -2) && t > d0 + 8 * 3.6e6 && t < d0 + 14 * 3.6e6) continue;
        b.hr.push({ source: band, tMs: t, utcOffsetS: 3600, bpm: 60 + ((t / 60_000) % 20), motion: null });
      }
    }
    // Steps on one day only.
    const [s0] = civilDayBounds(shift(today, -2), TZ);
    for (let t = s0 + 9 * 3.6e6; t < s0 + 12 * 3.6e6; t += 300_000) b.obs.push({ source: rec, dataType: "steps", startMs: t, endMs: t + 300_000, variant: "", utcOffsetS: 3600, value: 100, unit: "count" });
    // A night with no stages and no summary, and one lone HRV sample.
    const [n0] = civilDayBounds(shift(today, -1), TZ);
    b.sleep.push({ source: rec, id: "sparse-night", startMs: n0 - 3.6e6, endMs: n0 + 6 * 3.6e6, startOffsetS: 3600, endOffsetS: 3600, sleepType: "CLASSIC", isMain: true, isNap: false, stagesStatus: null, summary: null, updatedAt: null, stages: [] });
    b.obs.push({ source: band, dataType: "heart-rate-variability", startMs: n0 + 3.6e6, endMs: n0 + 3.6e6, variant: "", utcOffsetS: 3600, value: 48, unit: "ms" });
    writeBatch(db, b, null);
    expectAllViewsOk(db, today);
    const steps = intervalSumSeries(db, "steps", shift(today, -6), today, 3600);
    expect(steps.get(shift(today, -2))).toBe(3600);
    expect(steps.has(shift(today, -3))).toBe(false); // no row = missing, not 0
    const night = nightSeries(db, shift(today, -1), shift(today, -1), 3600).nights.get(shift(today, -1));
    expect(night?.minutesAsleep ?? null).toBeNull(); // no summary → unknown, not 0
  });
});

describe("duplicate measurements", () => {
  it("the same steps / zone minutes from two sources are counted once (reconciled wins)", () => {
    const date = "2026-03-10";
    const [d0] = civilDayBounds(date, TZ);
    const b = emptyBatch();
    for (let t = d0 + 9 * 3.6e6; t < d0 + 10 * 3.6e6; t += 300_000) {
      b.obs.push({ source: rec, dataType: "steps", startMs: t, endMs: t + 300_000, variant: "", utcOffsetS: 3600, value: 200, unit: "count" });
      b.obs.push({ source: phone, dataType: "steps", startMs: t, endMs: t + 300_000, variant: "", utcOffsetS: 3600, value: 230, unit: "count" });
      b.obs.push({ source: rec, dataType: "active-zone-minutes", startMs: t, endMs: t + 60_000, variant: "CARDIO", utcOffsetS: 3600, value: 2, unit: "AZM" });
      b.obs.push({ source: phone, dataType: "active-zone-minutes", startMs: t, endMs: t + 60_000, variant: "CARDIO", utcOffsetS: 3600, value: 2, unit: "AZM" });
    }
    writeBatch(db, b, null);
    expect(intervalSumSeries(db, "steps", date, date, 3600).get(date)).toBe(12 * 200);
    expect(intervalVariantSeries(db, "active-zone-minutes", date, date, 3600).get(date)).toEqual({ CARDIO: 24 });
    expect(metricSeries(db, METRIC_BY_ID.get("steps")!, date, date, 3600).get(date)).toBe(2400);
    expect(dataQuality(db)["day-streams with >1 source (steps, energy, …; one is used)"]).toBe(2);
    expectAllViewsOk(db, "2026-03-12");
  });
  it("without a reconciled source, the larger source is used (never the sum)", () => {
    const date = "2026-03-10";
    const [d0] = civilDayBounds(date, TZ);
    const b = emptyBatch();
    b.obs.push({ source: band, dataType: "steps", startMs: d0 + 3.6e7, endMs: d0 + 3.6e7 + 3.6e6, variant: "", utcOffsetS: 3600, value: 900, unit: "count" });
    b.obs.push({ source: phone, dataType: "steps", startMs: d0 + 3.6e7, endMs: d0 + 3.6e7 + 3.6e6, variant: "", utcOffsetS: 3600, value: 1000, unit: "count" });
    writeBatch(db, b, null);
    expect(intervalSumSeries(db, "steps", date, date, 3600).get(date)).toBe(1000);
  });
  it("a scale reading and a manual entry a minute apart give one daily weight; overlapping main nights give one night", () => {
    const date = "2026-03-10";
    const t = zonedInstant(date, 7, 0, TZ);
    const b = emptyBatch();
    b.obs.push({ source: scale, dataType: "weight", startMs: t.tMs, endMs: t.tMs, variant: "", utcOffsetS: t.offsetS, value: 80.2, unit: "kg" });
    const [n0] = civilDayBounds(date, TZ);
    for (const [id, src] of [["night-a", band], ["night-b", rec]] as const) {
      b.sleep.push({ source: src, id, startMs: n0 - 3.6e6, endMs: n0 + 7 * 3.6e6, startOffsetS: 3600, endOffsetS: 3600, sleepType: "STAGES", isMain: true, isNap: false, stagesStatus: "SUCCEEDED", updatedAt: null, stages: [], summary: { minutesAsleep: id === "night-a" ? "420" : "410" } });
    }
    writeBatch(db, b, null);
    expect(addManualWeight(db, { tMs: t.tMs + 60_000, offsetS: t.offsetS, kg: 80.2 })).toEqual({ ok: false, reason: "duplicate" });
    expect(addManualWeight(db, { tMs: t.tMs + 60_000, offsetS: t.offsetS, kg: 80.6 })).toEqual({ ok: true });
    expect(weightData(db, 3600).daily.filter((d) => d.date === date)).toHaveLength(1);
    expect(weightData(db, 3600).daily[0]).toMatchObject({ weightKg: 80.2, count: 2 }); // first morning weigh-in, not the mean
    const nights = nightSeries(db, date, date, 3600);
    expect(nights.nights.get(date)?.minutesAsleep).toBe(420); // one night (the longer), not 830
    expect(dataQuality(db)["overlapping main sleep sessions"]).toBe(1);
    expectAllViewsOk(db, date);
  });
});

describe("missing nutrition values", () => {
  it("foods without calories or macros keep totals honest and stay out of energy balance", () => {
    const today = "2026-03-20";
    const id = (createCustomFood(db, { name: "Label without energy (fictional)", brand: null, basis: "100g", nutrients: { ...EMPTY_NUTRIENTS, protein: 10 }, servings: [], note: null }) as { id: string }).id;
    const ok = (createCustomFood(db, { name: "Complete food (fictional)", brand: null, basis: "100g", nutrients: { ...EMPTY_NUTRIENTS, kcal: 200, protein: 5, carbs: 30, fat: 6 }, servings: [], note: null }) as { id: string }).id;
    for (let i = 1; i <= 6; i++) {
      const d = shift(today, -i);
      logFood(db, { foodId: ok, date: d, meal: "lunch", amount: { quantity: 500, unit: "g" } });
      if (i === 1) logFood(db, { foodId: id, date: d, meal: "lunch", amount: { quantity: 100, unit: "g" } });
      setDayComplete(db, d, true);
    }
    logFood(db, { foodId: ok, date: shift(today, -2), meal: "dinner", amount: { quantity: 100, unit: "g" }, status: "planned" });
    const day = nutritionDay(db, shift(today, -1), today, TZ, 3600);
    expect(day.eaten.values.kcal).toBe(1000);
    expect(day.eaten.missing.kcal).toBe(1);
    const h = nutritionHistory(db, today, 3600, "7d");
    expect(h.days.find((d) => d.date === shift(today, -2))!.kcal).toBe(1000); // planned entry not counted
    expect(h.average.values.kcal).toBe(1000);
    expectAllViewsOk(db, today);
  });
});

describe("daylight-saving days", () => {
  it("all read models run on and around both DST changes (23 h and 25 h days)", () => {
    for (const day of ["2026-03-29", "2026-10-25"]) {
      const b = emptyBatch();
      const [d0, d1] = civilDayBounds(day, TZ);
      for (let t = d0; t < d1; t += 120_000) b.hr.push({ source: band, tMs: t, utcOffsetS: null, bpm: 64, motion: null });
      writeBatch(db, b, null);
      expect((d1 - d0) / 3.6e6).toBe(day === "2026-03-29" ? 23 : 25);
      expectAllViewsOk(db, day);
      expectAllViewsOk(db, shift(day, 1));
    }
  });
});

describe("historical database migrations", () => {
  it.skipIf(WINDOWS_ONLY)("a database created at every earlier version upgrades to the current schema with its data intact", async () => {
    const Database = (await import("better-sqlite3")).default;
    const { drizzle } = await import("drizzle-orm/better-sqlite3");
    const { migrate } = await import("drizzle-orm/better-sqlite3/migrator");
    const src = path.join(process.cwd(), "src/server/db/migrations");
    const tags = (JSON.parse(readFileSync(path.join(src, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] }).entries.map((e) => e.tag);
    for (let k = 0; k < tags.length - 1; k++) {
      const dir = path.join(home, `m${k}`);
      cpSync(src, dir, { recursive: true });
      const j = JSON.parse(readFileSync(path.join(dir, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
      j.entries = j.entries.slice(0, k + 1);
      writeFileSync(path.join(dir, "meta/_journal.json"), JSON.stringify(j));
      for (const f of readdirSync(dir)) if (f.endsWith(".sql") && !tags.slice(0, k + 1).includes(f.replace(/\.sql$/, ""))) rmSync(path.join(dir, f));
      const file = path.join(home, `v${k}.db`);
      const raw = new Database(file);
      migrate(drizzle(raw), { migrationsFolder: dir });
      raw.prepare("insert into sources (provider, key, platform, device_name) values ('google', 'band', 'FITBIT', 'Test band')").run();
      const t = zonedInstant("2026-03-10", 7, 0, TZ).tMs;
      raw.prepare("insert into heart_rate_samples (source_id, t_ms, bpm, utc_offset_s) values (1, ?, 61, 3600)").run(t);
      raw.prepare("insert into observations (data_type, source_id, start_ms, end_ms, variant, utc_offset_s, value, unit) values ('weight', 1, ?, ?, '', 3600, 79.9, 'kg')").run(t, t);
      raw.prepare("insert into settings (key, value, updated_at) values ('sleepNeedMin', '480', 1)").run();
      raw.close();
      const up = openDatabase(file);
      const q = dataQuality(up);
      expect(q["sqlite quick_check"]).toBe("ok");
      expect(q["migrations applied / shipped"]).toBe(`${tags.length} / ${tags.length}`);
      expect(weightData(up, 3600).daily).toMatchObject([{ date: "2026-03-10", weightKg: 79.9 }]);
      expect((up.$client.prepare("select count(*) n from heart_rate_samples").get() as { n: number }).n).toBe(1);
      const r = runAllViews(up, "2026-03-12", 3600, TZ);
      expect(r.filter((x) => x.error).map((x) => `${tags[k]} → ${x.name}: ${x.error}`)).toEqual([]);
      up.$client.close();
    }
  }, 30_000); // grows with every release: one database per historical schema version, every read model on each
});
