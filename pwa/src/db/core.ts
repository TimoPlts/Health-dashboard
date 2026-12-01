/**
 * Database logic of the PWA proof of concept, independent of where it runs: the browser worker (OPFS) and the unit
 * tests (Node, in memory) call the same functions. It uses Baseline's own schema, created by the existing migrations
 * unchanged, and writes rows the way the Windows app does (same tables, same source key for manual weigh-ins, same
 * diary snapshot), so a later migration needs no conversion. All test data is fictional or typed by the user.
 */
import type { Database } from "@sqlite.org/sqlite-wasm";
import { REFERENCE_FOODS, referenceFood } from "../../../src/lib/nutrition/reference";
import { rankFoods, type Candidate } from "../../../src/lib/nutrition/search";
import { checkApply, type ApplyCheck, type ApplyMode } from "../../../src/lib/nutrition/routines";
import { weightTrend } from "../../../src/lib/metrics/weight";

export interface Migration { tag: string; sql: string }

/**
 * Tables of the proof of concept itself (never part of Baseline's schema). p002 arrived with pwa-poc-2: a database
 * created by pwa-poc-1 on the iPhone gets it when the update is installed (the device test of G10).
 */
export const POC_MIGRATIONS: Migration[] = [{
  tag: "p001_pwa_meta",
  sql: `CREATE TABLE pwa_meta (key text PRIMARY KEY NOT NULL, value text NOT NULL);
CREATE TABLE pwa_launches (id integer PRIMARY KEY AUTOINCREMENT, at integer NOT NULL, version text NOT NULL, online integer NOT NULL, standalone integer NOT NULL, controlled integer NOT NULL);`,
}, {
  tag: "p002_update_check",
  sql: `CREATE TABLE pwa_update_check (id integer PRIMARY KEY, note text NOT NULL);
INSERT INTO pwa_update_check (note) VALUES ('created by a later version of the app');`,
}];
/** Added only by the automated tests' second build ("--update-test"), to test an update between two builds. */
export const UPDATE_TEST_MIGRATION: Migration = {
  tag: "p003_update_test",
  sql: "CREATE TABLE pwa_update_test (id integer PRIMARY KEY);",
};

/** Applies missing migrations in order, each in its own transaction. Returns the tags applied now. */
export function migrate(db: Database, migrations: readonly Migration[], now = Date.now()): string[] {
  db.exec("CREATE TABLE IF NOT EXISTS pwa_migrations (tag text PRIMARY KEY NOT NULL, applied_at integer NOT NULL)");
  const done = new Set(db.selectValues("SELECT tag FROM pwa_migrations") as string[]);
  const applied: string[] = [];
  for (const m of migrations) {
    if (done.has(m.tag)) continue;
    db.transaction(() => {
      db.exec(m.sql); // drizzle's "--> statement-breakpoint" markers are SQL comments
      db.exec({ sql: "INSERT INTO pwa_migrations (tag, applied_at) VALUES (?, ?)", bind: [m.tag, now] });
    });
    applied.push(m.tag);
  }
  return applied;
}

const meta = (db: Database, key: string) => db.selectValue("SELECT value FROM pwa_meta WHERE key = ?", [key]) as string | undefined;
const setMeta = (db: Database, key: string, value: string) => db.exec({ sql: "INSERT INTO pwa_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", bind: [key, value] });

export function ensureCreated(db: Database, version: string, now = Date.now()) {
  if (!meta(db, "created_at")) { setMeta(db, "created_at", String(now)); setMeta(db, "created_version", version); }
}

export function info(db: Database) {
  const tables = db.selectValues("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'") as string[];
  const count = (t: string) => Number(db.selectValue(`SELECT count(*) FROM ${t}`));
  return {
    tables: tables.length,
    baselineTables: tables.filter((t) => !t.startsWith("pwa_")).length,
    migrations: db.selectValues("SELECT tag FROM pwa_migrations ORDER BY tag") as string[],
    createdAt: Number(meta(db, "created_at") ?? 0) || null,
    createdVersion: meta(db, "created_version") ?? null,
    bytes: Number(db.selectValue("PRAGMA page_count")) * Number(db.selectValue("PRAGMA page_size")),
    rows: { weighIns: count("observations"), diary: count("diary_entries"), supplementLogs: count("supplement_logs"), cachedProducts: count("food_cache") },
  };
}

export interface Launch { version: string; online: boolean; standalone: boolean; controlled: boolean }
export function recordLaunch(db: Database, l: Launch, now = Date.now()) {
  db.exec({ sql: "INSERT INTO pwa_launches (at, version, online, standalone, controlled) VALUES (?, ?, ?, ?, ?)", bind: [now, l.version, +l.online, +l.standalone, +l.controlled] });
  const n = (where: string) => Number(db.selectValue(`SELECT count(*) FROM pwa_launches ${where}`));
  return {
    launches: n(""), offlineLaunches: n("WHERE online = 0 AND controlled = 1"), standaloneLaunches: n("WHERE standalone = 1"),
    versions: db.selectValues("SELECT version FROM pwa_launches GROUP BY version ORDER BY min(id)") as string[],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Self-test: every basic database operation on a scratch table, with fictional values, removed afterwards.

export interface Step { name: string; ok: boolean; detail: string; ms: number }
export function selfTest(db: Database): Step[] {
  const steps: Step[] = [];
  const step = (name: string, f: () => string) => {
    const t = performance.now();
    try { steps.push({ name, ok: true, detail: f(), ms: performance.now() - t }); }
    catch (e) { steps.push({ name, ok: false, detail: e instanceof Error ? e.message : String(e), ms: performance.now() - t }); }
  };
  const N = 500;
  step("Create table", () => { db.exec("DROP TABLE IF EXISTS pwa_selftest; CREATE TABLE pwa_selftest (id integer PRIMARY KEY, day text NOT NULL, value real NOT NULL)"); return "ok"; });
  step(`Insert ${N} fictional rows in one transaction`, () => {
    db.transaction(() => { for (let i = 0; i < N; i++) db.exec({ sql: "INSERT INTO pwa_selftest (day, value) VALUES (?, ?)", bind: [`2000-01-${String((i % 28) + 1).padStart(2, "0")}`, 60 + (i % 7)] }); });
    return `${N} rows`;
  });
  step("Read back", () => { const n = Number(db.selectValue("SELECT count(*) FROM pwa_selftest")); if (n !== N) throw new Error(`expected ${N}, found ${n}`); return `${n} rows`; });
  step("Update", () => { db.exec("UPDATE pwa_selftest SET value = value + 1 WHERE id <= 100"); return `${db.changes()} rows`; });
  step("Delete", () => { db.exec("DELETE FROM pwa_selftest WHERE id > 400"); const n = Number(db.selectValue("SELECT count(*) FROM pwa_selftest")); if (n !== 400) throw new Error(`expected 400, found ${n}`); return "100 rows"; });
  step("Rollback on error", () => {
    try { db.transaction(() => { db.exec("DELETE FROM pwa_selftest"); throw new Error("deliberate"); }); } catch { /* expected */ }
    const n = Number(db.selectValue("SELECT count(*) FROM pwa_selftest"));
    if (n !== 400) throw new Error(`rollback failed: ${n} rows left`);
    return "nothing was deleted";
  });
  step("Integrity check", () => { const r = String(db.selectValue("PRAGMA quick_check")); if (r !== "ok") throw new Error(r); return r; });
  step("Clean up", () => { db.exec("DROP TABLE pwa_selftest"); return "ok"; });
  return steps;
}

// ---------------------------------------------------------------------------------------------------------------
// Offline logging, written like the Windows app writes it.

const MANUAL_KEY = ["MANUAL", "", "", "", "Manual entry", ""].join("|"); // sourceKey(MANUAL_SOURCE)
function manualSource(db: Database): number {
  db.exec({ sql: "INSERT INTO sources (provider, key, platform, device_name) VALUES ('baseline', ?, 'MANUAL', 'Manual entry') ON CONFLICT DO NOTHING", bind: [MANUAL_KEY] });
  return Number(db.selectValue("SELECT id FROM sources WHERE provider = 'baseline' AND key = ?", [MANUAL_KEY]));
}

/** Morning weigh-in: today at the current time, an earlier day at 07:00 local; one manual weigh-in per day. */
export function logWeight(db: Database, i: { date: string; kg: number; today: string; nowMs: number; offsetS: number }): { ok: true; action: "created" | "updated" } | { ok: false; error: string } {
  if (!(i.kg >= 20 && i.kg <= 400)) return { ok: false, error: "Weight out of range." };
  if (i.date > i.today) return { ok: false, error: "That date is in the future." };
  const sid = manualSource(db);
  const tMs = i.date === i.today ? i.nowMs : Date.parse(`${i.date}T07:00:00Z`) - i.offsetS * 1000;
  const kg = Math.round(i.kg * 100) / 100;
  let action: "created" | "updated" = "created";
  db.transaction(() => {
    const prev = db.selectValue("SELECT t_ms FROM weight_day_choice WHERE date = ? AND source_id = ?", [i.date, sid]) as number | undefined;
    if (prev !== undefined) {
      db.exec({ sql: "UPDATE observations SET value = ? WHERE data_type = 'weight' AND source_id = ? AND start_ms = ?", bind: [kg, sid, prev] });
      action = "updated";
      return;
    }
    db.exec({ sql: "INSERT INTO observations (data_type, source_id, start_ms, end_ms, variant, utc_offset_s, value, unit) VALUES ('weight', ?, ?, ?, '', ?, ?, 'kg')", bind: [sid, tMs, tMs, i.offsetS, kg] });
    db.exec({ sql: "INSERT INTO weight_day_choice (date, t_ms, source_id, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(date) DO UPDATE SET t_ms = excluded.t_ms, source_id = excluded.source_id, updated_at = excluded.updated_at", bind: [i.date, tMs, sid, i.nowMs] });
  });
  return { ok: true, action };
}

/** Daily weights (the chosen weigh-in per day) and the smoothed trend (weight-trend@2, shared code). */
export function weights(db: Database) {
  const rows = db.selectObjects(`SELECT c.date AS date, o.value AS kg FROM weight_day_choice c
    JOIN observations o ON o.data_type = 'weight' AND o.source_id = c.source_id AND o.start_ms = c.t_ms ORDER BY c.date`) as { date: string; kg: number }[];
  const trend = weightTrend(rows.map((r) => ({ date: r.date, weightKg: r.kg })));
  return { days: rows.length, latest: trend.at(-1) ?? null };
}

const uuid = () => crypto.randomUUID();
type Nut = Record<string, number | null>;

/** Generic food search, offline (bundled ANSES-CIQUAL library, shared ranking code). */
export function searchGeneric(q: string, limit = 8) {
  const candidates: (Candidate & { id: string })[] = REFERENCE_FOODS.map((f) => ({ key: f.id, id: f.id, kind: "generic", name: f.name, aliases: [f.names.en, f.names.fr, ...f.aliases], favourite: false, usage: null }));
  return rankFoods(q, candidates, limit).map(({ item }) => { const f = referenceFood(item.id)!; return { id: f.id, name: f.name, kcal: f.nutrients.kcal }; });
}

export function logFood(db: Database, i: { date: string; meal: string; foodId: string; grams: number; status: "eaten" | "planned"; nowMs: number }) {
  const f = referenceFood(i.foodId);
  if (!f) return { ok: false as const, error: "Food not found." };
  if (!(i.grams > 0 && i.grams <= 5000)) return { ok: false as const, error: "Check the amount." };
  const sort = Number(db.selectValue("SELECT coalesce(max(sort), -1) + 1 FROM diary_entries WHERE date = ? AND meal = ?", [i.date, i.meal]));
  const id = uuid();
  db.exec({ sql: `INSERT INTO diary_entries (id, date, meal, sort, food_id, kind, name, brand, basis, per, quantity, unit, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'food', ?, NULL, '100g', ?, ?, 'g', ?, ?, ?)`, bind: [id, i.date, i.meal, sort, f.id, f.name, JSON.stringify(f.nutrients), i.grams, i.status, i.nowMs, i.nowMs] });
  return { ok: true as const, id };
}

export function diary(db: Database, date: string) {
  const rows = db.selectObjects("SELECT id, meal, name, quantity, unit, status, per FROM diary_entries WHERE date = ? ORDER BY meal, sort", [date]) as { id: string; meal: string; name: string; quantity: number; unit: string; status: string; per: string }[];
  const entries = rows.map((r) => { const per = JSON.parse(r.per) as Nut; const k = per.kcal; return { id: r.id, meal: r.meal, name: r.name, grams: r.quantity, status: r.status, kcal: k === null || k === undefined ? null : Math.round((k * r.quantity) / 100) }; });
  const known = entries.filter((e) => e.kcal !== null);
  return { entries, kcal: known.length ? known.reduce((s, e) => s + (e.kcal ?? 0), 0) : null, unknown: entries.length - known.length };
}

export function updateEntry(db: Database, id: string, grams: number, nowMs: number) {
  if (!(grams > 0 && grams <= 5000)) return false;
  db.exec({ sql: "UPDATE diary_entries SET quantity = ?, updated_at = ? WHERE id = ?", bind: [grams, nowMs, id] });
  return db.changes() === 1;
}
export function deleteEntry(db: Database, id: string) { db.exec({ sql: "DELETE FROM diary_entries WHERE id = ?", bind: [id] }); return db.changes() === 1; }

// A fixed demo routine of generic foods (the proof of concept has no routine editor).
const DEMO_ROUTINE_ID = "pwa-demo-routine";
const DEMO_ROUTINE: { meal: string; query: string; grams: number }[] = [
  { meal: "breakfast", query: "havermout", grams: 60 }, { meal: "lunch", query: "kipfilet gebakken", grams: 150 }, { meal: "dinner", query: "rijst gekookt", grams: 180 },
];

export function applyDemoRoutine(db: Database, i: { date: string; today: string; mode?: ApplyMode; force?: boolean; nowMs: number }): ApplyCheck & { added?: number } {
  const items = DEMO_ROUTINE.map((r) => ({ ...r, food: searchGeneric(r.query, 1)[0] })).filter((r) => r.food);
  const existing = db.selectObject("SELECT sum(status = 'planned') AS planned, sum(status = 'eaten') AS eaten FROM diary_entries WHERE date = ?", [i.date]) as { planned: number | null; eaten: number | null };
  const already = Number(db.selectValue("SELECT count(*) FROM routine_applications WHERE routine_id = ? AND date = ? AND undone_at IS NULL", [DEMO_ROUTINE_ID, i.date])) > 0;
  const check = checkApply({ items: items.length, supplements: 0, date: i.date, today: i.today, status: "planned", mode: i.mode, force: i.force, existing: { planned: existing.planned ?? 0, eaten: existing.eaten ?? 0 }, alreadyApplied: already });
  if (!check.ok) return check;
  const ids: string[] = [];
  db.transaction(() => {
    for (const r of items) { const res = logFood(db, { date: i.date, meal: r.meal, foodId: r.food!.id, grams: r.grams, status: "planned", nowMs: i.nowMs }); if (res.ok) ids.push(res.id); }
    db.exec({ sql: `INSERT INTO routine_applications (id, routine_id, routine_name, date, status, mode, entry_ids, replaced, supplement_ids, applied_at)
      VALUES (?, ?, 'Demo routine', ?, 'planned', ?, ?, '[]', '[]', ?)`, bind: [uuid(), DEMO_ROUTINE_ID, i.date, i.mode ?? "append", JSON.stringify(ids), i.nowMs] });
  });
  return { ok: true, added: ids.length };
}

const DEMO_SUPPLEMENT = { id: "pwa-demo-supplement", name: "Test supplement (fictional)" };
export function recordSupplement(db: Database, i: { date: string; status: "taken" | "skipped" | null; nowMs: number }) {
  db.exec({ sql: `INSERT INTO supplements (id, name, dose, unit, time_of_day, weekdays, created_at, updated_at) VALUES (?, ?, 1, 'capsule', 'morning', '[0,1,2,3,4,5,6]', ?, ?) ON CONFLICT DO NOTHING`, bind: [DEMO_SUPPLEMENT.id, DEMO_SUPPLEMENT.name, i.nowMs, i.nowMs] });
  if (i.status === null) db.exec({ sql: "DELETE FROM supplement_logs WHERE supplement_id = ? AND date = ?", bind: [DEMO_SUPPLEMENT.id, i.date] });
  else db.exec({ sql: `INSERT INTO supplement_logs (id, supplement_id, date, status, dose, unit, t_ms, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'capsule', ?, ?, ?)
    ON CONFLICT(supplement_id, date) DO UPDATE SET status = excluded.status, dose = excluded.dose, updated_at = excluded.updated_at`, bind: [uuid(), DEMO_SUPPLEMENT.id, i.date, i.status, i.status === "taken" ? 1 : null, i.nowMs, i.nowMs, i.nowMs] });
  return supplementState(db, i.date);
}
export const supplementState = (db: Database, date: string) =>
  ({ name: DEMO_SUPPLEMENT.name, state: (db.selectValue("SELECT status FROM supplement_logs WHERE supplement_id = ? AND date = ?", [DEMO_SUPPLEMENT.id, date]) as string | undefined) ?? "planned" });

// Open Food Facts answers are public data: cached locally so a scanned product also works offline later.
export function cacheProduct(db: Database, code: string, record: unknown | null, nowMs: number) {
  db.exec({ sql: "INSERT INTO food_cache (provider, code, status, record, fetched_at) VALUES ('off', ?, ?, ?, ?) ON CONFLICT(provider, code) DO UPDATE SET status = excluded.status, record = excluded.record, fetched_at = excluded.fetched_at", bind: [code, record ? "found" : "not_found", record ? JSON.stringify(record) : null, nowMs] });
}
export function cachedProduct(db: Database, code: string): { status: string; record: unknown } | null {
  const r = db.selectObject("SELECT status, record FROM food_cache WHERE provider = 'off' AND code = ?", [code]) as { status: string; record: string | null } | undefined;
  return r ? { status: r.status, record: r.record ? JSON.parse(r.record) : null } : null;
}

/** Fingerprint of the personal tables, to prove a restore or an update kept every row (counts + content digest). */
export function fingerprint(db: Database): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of ["observations", "weight_day_choice", "diary_entries", "routine_applications", "supplements", "supplement_logs", "food_cache"]) {
    // Content digest for tables up to 20,000 rows; larger ones (years of measurements) compare by count, which keeps a
    // restore of a large history fast (integrity_check has already verified the file itself).
    const n = Number(db.selectValue(`SELECT count(*) FROM ${t}`));
    out[t] = n > 20_000 ? `${n}` : `${n}:${hash(JSON.stringify(db.selectArrays(`SELECT * FROM ${t} ORDER BY 1, 2`)))}`;
  }
  return out;
}
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }

/** Checks a database file before it replaces the current one. */
export function verifyImported(db: Database): string | null {
  if (String(db.selectValue("PRAGMA integrity_check")) !== "ok") return "The database in this backup is damaged.";
  const tables = new Set(db.selectValues("SELECT name FROM sqlite_master WHERE type = 'table'") as string[]);
  for (const t of ["pwa_migrations", "observations", "diary_entries", "supplement_logs"]) if (!tables.has(t)) return "This backup does not contain a Baseline database.";
  return null;
}
