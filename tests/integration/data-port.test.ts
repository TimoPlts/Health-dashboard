import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDatabase, type DB } from "@/server/db/client";
import { writeBatch } from "@/server/store";
import { emptyBatch, type SourceDescriptor } from "@/server/providers/google/normalize";
import { designateMorning, logMorningWeight, weightData, type WeightEntryLocal } from "@/server/weight";
import { weightHistory } from "@/server/analytics/weight";
import { serverPort } from "@/server/port";
import { httpWeightCommands } from "@/ui/port";
import { projectWeightHistory } from "@/lib/weight-history";
import { WEIGHT_ERRORS } from "@/lib/port";
import { zonedInstant } from "@/lib/time";

// FICTIONAL data only. DataPort proof of concept (docs/ARCHITECTURE.md § DataPort): the refactor must not change behaviour.
const TZ = "Europe/Brussels", FB = 3600, TODAY = "2026-03-20";
const NOW = zonedInstant(TODAY, 7, 15, TZ).tMs;
const scale: SourceDescriptor = { provider: "google", platform: "FITBIT", deviceName: "Smart scale" };
let db: DB;
beforeEach(() => { db = openDatabase(":memory:"); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const day = (o: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + o * 86_400_000).toISOString().slice(0, 10);
const google = (date: string, hh: number, mm: number, kg: number) => {
  const b = emptyBatch();
  const t = zonedInstant(date, hh, mm, TZ);
  b.obs.push({ source: scale, dataType: "weight", startMs: t.tMs, endMs: t.tMs, variant: "", utcOffsetS: t.offsetS, value: kg, unit: "kg" });
  writeBatch(db, b, null);
  return t;
};
const ctx = () => ({ db, tz: TZ, fb: FB, today: TODAY });

/** The read model exactly as it was before the refactor (v0.9.1, src/server/analytics/weight.ts), kept as the reference. */
function referenceHistory(d: DB, fbOffsetS: number, tz: string, limitDays = 120) {
  const { daily, entries } = weightData(d, fbOffsetS);
  const tf = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const chosen = new Map(daily.map((x) => [x.date, x]));
  const byDate = new Map<string, WeightEntryLocal[]>();
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const dates = [...byDate.keys()].sort().reverse();
  return {
    totalDays: dates.length, totalEntries: entries.length,
    days: dates.slice(0, limitDays).map((date) => ({
      date, basis: chosen.get(date)!.basis,
      entries: byDate.get(date)!.map((e) => ({ key: e.key, tMs: e.tMs, sourceId: e.sourceId, time: tf.format(e.tMs), kg: e.kg, manual: e.manual, source: e.source, note: e.note, day: e.key === chosen.get(date)!.key })),
    })),
  };
}

function mixedHistory() {
  // Google mornings, an evening reading, a missing day, manual entries with a note, and an explicit designation.
  for (let o = -12; o <= -1; o++) if (o !== -5) google(day(o), 6, 50 + (o % 3), 80 - o * 0.05);
  const evening = google(day(-3), 21, 30, 81.4);
  logMorningWeight(db, { date: day(-5), kg: 79.6, note: "after travel (fictional)", today: TODAY, nowMs: NOW, tz: TZ, fbOffsetS: FB });
  logMorningWeight(db, { date: TODAY, kg: 79.4, note: null, today: TODAY, nowMs: NOW, tz: TZ, fbOffsetS: FB });
  designateMorning(db, evening.tMs, (db.$client.prepare("select id from sources where device_name = 'Smart scale'").get() as { id: number }).id, FB);
}

describe("DataPort proof of concept: weight history (read-only screen)", () => {
  it("the port returns exactly what the pre-refactor read model returned", async () => {
    mixedHistory();
    const ref = referenceHistory(db, FB, TZ);
    expect(ref.totalEntries).toBeGreaterThan(12);
    expect(await serverPort(ctx()).weight.history()).toEqual(ref);
    expect(weightHistory(db, FB, TZ)).toEqual(ref);
    expect(weightHistory(db, FB, TZ, 3)).toEqual(referenceHistory(db, FB, TZ, 3)); // limit respected
  });
  it("an empty database gives an empty history, as before", async () => {
    expect(await serverPort(ctx()).weight.history()).toEqual(referenceHistory(db, FB, TZ));
  });
  it("the projection is pure: same rows in, same history out (what a device adapter will call)", () => {
    mixedHistory();
    const data = weightData(db, FB);
    expect(projectWeightHistory(data, TZ)).toEqual(referenceHistory(db, FB, TZ));
  });
});

describe("DataPort proof of concept: morning weigh-in (logging interaction)", () => {
  it("creates, corrects in place, links to a scale reading, and refuses future dates and impossible weights", async () => {
    const w = serverPort(ctx()).weight;
    expect(await w.logMorning({ date: TODAY, kg: 80.2, note: null })).toEqual({ ok: true, action: "created" });
    expect(await w.logMorning({ date: TODAY, kg: 80.0, note: "fictional" })).toEqual({ ok: true, action: "updated" });
    google(day(-1), 7, 0, 80.6);
    expect(await w.logMorning({ date: day(-1), kg: 80.6, note: null })).toEqual({ ok: true, action: "linked" });
    expect(await w.logMorning({ date: day(1), kg: 80, note: null })).toEqual({ ok: false, error: WEIGHT_ERRORS.future });
    expect(await w.logMorning({ date: TODAY, kg: 400, note: null })).toEqual({ ok: false, error: WEIGHT_ERRORS.range });
    // Same messages the API used to return.
    expect(WEIGHT_ERRORS).toMatchObject({ future: "That date is in the future.", range: "Weight out of range." });
  });
  it("the browser adapter posts the same request as before and maps the response", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    let next = respond(200, { ok: true, action: "updated" });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return next; }));
    expect(await httpWeightCommands.logMorning({ date: TODAY, kg: 80.1, note: null })).toEqual({ ok: true, action: "updated" });
    expect(calls[0]).toEqual({ url: "/api/weight", body: { mode: "morning", date: TODAY, kg: 80.1, note: null } });
    next = respond(400, { error: WEIGHT_ERRORS.future });
    expect(await httpWeightCommands.logMorning({ date: day(1), kg: 80, note: null })).toEqual({ ok: false, error: WEIGHT_ERRORS.future });
    next = new Response("not json", { status: 500 });
    expect(await httpWeightCommands.logMorning({ date: TODAY, kg: 80, note: null })).toEqual({ ok: false, error: "Could not save" });
  });
});
