import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import sqlite3InitModule, { type Database, type Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { openDatabase } from "@/server/db/client";
import * as core from "../../pwa/src/db/core";

// The PWA's database logic on the official SQLite WASM build (in memory, Node), with fictional values.
const DIR = path.resolve("src/server/db/migrations");
const MIGRATIONS: core.Migration[] = (JSON.parse(readFileSync(path.join(DIR, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] }).entries
  .map((e) => ({ tag: e.tag, sql: readFileSync(path.join(DIR, `${e.tag}.sql`), "utf8") }));
let sqlite3: Sqlite3Static;
beforeAll(async () => { sqlite3 = await sqlite3InitModule(); });
const fresh = (): Database => { const db = new sqlite3.oo1.DB(":memory:", "c"); core.migrate(db, [...MIGRATIONS, ...core.POC_MIGRATIONS]); core.ensureCreated(db, "test"); return db; };
const TODAY = "2026-03-18", NOW = Date.parse("2026-03-18T08:00:00Z");

describe("PWA database (SQLite WASM)", () => {
  it("Baseline's own migrations create exactly the Windows app's schema (every table and column)", () => {
    const wasm = fresh();
    const win = openDatabase(":memory:");
    const cols = (rows: { t: string; c: string; ty: string; nn: number; pk: number }[]) => rows.map((r) => `${r.t}.${r.c}:${r.ty}:${r.nn}:${r.pk}`).sort();
    const q = "SELECT m.name AS t, p.name AS c, p.type AS ty, p.\"notnull\" AS nn, p.pk AS pk FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE 'pwa_%' AND m.name NOT LIKE '__drizzle%'";
    const a = cols(wasm.selectObjects(q) as never);
    const b = cols(win.$client.prepare(q).all() as never);
    expect(a.length).toBeGreaterThan(300);
    expect(a).toEqual(b);
    win.$client.close();
  });

  it("migrations are idempotent and an update migration is applied once, keeping data", () => {
    const db = fresh();
    expect(core.migrate(db, [...MIGRATIONS, ...core.POC_MIGRATIONS])).toEqual([]);
    core.logWeight(db, { date: TODAY, kg: 70, today: TODAY, nowMs: NOW, offsetS: 3600 });
    expect(core.migrate(db, [...MIGRATIONS, ...core.POC_MIGRATIONS, core.UPDATE_TEST_MIGRATION])).toEqual(["p002_update_check"]);
    expect(core.weights(db).days).toBe(1);
    expect(core.info(db).createdVersion).toBe("test");
  });

  it("self-test passes and leaves nothing behind", () => {
    const db = fresh();
    const steps = core.selfTest(db);
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(db.selectValue("SELECT count(*) FROM sqlite_master WHERE name = 'pwa_selftest'")).toBe(0);
  });

  it("weigh-ins: one manual entry per day, written like the Windows app (source key, day choice)", () => {
    const db = fresh();
    expect(core.logWeight(db, { date: TODAY, kg: 72.44, today: TODAY, nowMs: NOW, offsetS: 3600 })).toEqual({ ok: true, action: "created" });
    expect(core.logWeight(db, { date: TODAY, kg: 72.1, today: TODAY, nowMs: NOW + 60_000, offsetS: 3600 })).toEqual({ ok: true, action: "updated" });
    expect(core.logWeight(db, { date: "2026-03-19", kg: 72, today: TODAY, nowMs: NOW, offsetS: 3600 })).toMatchObject({ ok: false });
    expect(core.logWeight(db, { date: TODAY, kg: 5, today: TODAY, nowMs: NOW, offsetS: 3600 })).toMatchObject({ ok: false });
    core.logWeight(db, { date: "2026-03-17", kg: 72.6, today: TODAY, nowMs: NOW, offsetS: 3600 });
    expect(db.selectValue("SELECT key FROM sources WHERE provider = 'baseline'")).toBe("MANUAL||||Manual entry|");
    expect(db.selectValue("SELECT start_ms FROM observations WHERE value = 72.6")).toBe(Date.parse("2026-03-17T06:00:00Z")); // 07:00 local
    const w = core.weights(db);
    expect(w.days).toBe(2);
    expect(w.latest).toMatchObject({ date: TODAY, weightKg: 72.1 });
  });

  it("food: generic search (offline), log, edit, delete, totals with unknown values kept unknown", () => {
    const db = fresh();
    const rice = core.searchGeneric("rijst gekookt")[0]!;
    expect(rice.name).toMatch(/rijst/i);
    expect(core.searchGeneric("chicken breast")[0]!.name).toMatch(/kip/i);
    const r = core.logFood(db, { date: TODAY, meal: "lunch", foodId: rice.id, grams: 200, status: "eaten", nowMs: NOW });
    expect(r.ok).toBe(true);
    const d = core.diary(db, TODAY);
    expect(d.entries).toHaveLength(1);
    expect(d.kcal).toBe(Math.round((rice.kcal! * 200) / 100));
    expect(core.updateEntry(db, (r as { id: string }).id, 250, NOW)).toBe(true);
    expect(core.diary(db, TODAY).entries[0]!.grams).toBe(250);
    expect(core.deleteEntry(db, (r as { id: string }).id)).toBe(true);
    expect(core.diary(db, TODAY)).toMatchObject({ entries: [], kcal: null });
    expect(core.logFood(db, { date: TODAY, meal: "lunch", foodId: "ref:ciqual:0", grams: 10, status: "eaten", nowMs: NOW }).ok).toBe(false);
  });

  it("routine: planned entries, conflict and duplicate checks (shared routines@1 rules)", () => {
    const db = fresh();
    expect(core.applyDemoRoutine(db, { date: TODAY, today: TODAY, nowMs: NOW })).toEqual({ ok: true, added: 3 });
    expect(core.diary(db, TODAY).entries.every((e) => e.status === "planned")).toBe(true);
    expect(core.applyDemoRoutine(db, { date: TODAY, today: TODAY, nowMs: NOW })).toMatchObject({ ok: false, reason: "duplicate" });
    expect(core.applyDemoRoutine(db, { date: TODAY, today: TODAY, nowMs: NOW, mode: "append", force: true })).toMatchObject({ ok: true });
    expect(core.diary(db, TODAY).entries).toHaveLength(6);
  });

  it("supplement: taken, skipped, undo (one record per day)", () => {
    const db = fresh();
    expect(core.supplementState(db, TODAY).state).toBe("planned");
    expect(core.recordSupplement(db, { date: TODAY, status: "taken", nowMs: NOW }).state).toBe("taken");
    expect(core.recordSupplement(db, { date: TODAY, status: "skipped", nowMs: NOW }).state).toBe("skipped");
    expect(db.selectValue("SELECT count(*) FROM supplement_logs")).toBe(1);
    expect(core.recordSupplement(db, { date: TODAY, status: null, nowMs: NOW }).state).toBe("planned");
  });

  it("export → import into a new database keeps every row (fingerprint), and damaged files are refused", () => {
    const db = fresh();
    core.logWeight(db, { date: TODAY, kg: 70, today: TODAY, nowMs: NOW, offsetS: 3600 });
    core.applyDemoRoutine(db, { date: TODAY, today: TODAY, nowMs: NOW });
    core.recordSupplement(db, { date: TODAY, status: "taken", nowMs: NOW });
    core.cacheProduct(db, "5410000000001", { name: "Fictional product" }, NOW);
    const bytes = sqlite3.capi.sqlite3_js_db_export(db);
    const copy = new sqlite3.oo1.DB(":memory:", "c");
    const p = sqlite3.wasm.allocFromTypedArray(bytes);
    copy.checkRc(sqlite3.capi.sqlite3_deserialize(copy, "main", p, bytes.length, bytes.length, sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE));
    expect(core.verifyImported(copy)).toBeNull();
    expect(core.fingerprint(copy)).toEqual(core.fingerprint(db));
    expect(core.cachedProduct(copy, "5410000000001")).toEqual({ status: "found", record: { name: "Fictional product" } });
    const empty = new sqlite3.oo1.DB(":memory:", "c");
    expect(core.verifyImported(empty)).toMatch(/does not contain a Baseline database/);
  });
});
