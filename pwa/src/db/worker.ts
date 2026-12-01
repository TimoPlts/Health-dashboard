/**
 * Database worker. SQLite (official WASM build) on the Origin Private File System through the "opfs-sahpool" VFS,
 * which needs no cross-origin isolation headers (GitHub Pages cannot send them). If the browser lacks the OPFS APIs
 * it needs, the database runs in memory and a full copy is saved to IndexedDB after every change (the fallback is
 * reported on the dashboard; it is fine for small databases only).
 *
 * The worker handles one message at a time, so a write always finishes before the next command, including "close"
 * before an app update is activated.
 */
import sqlite3InitModule, { type Database, type SAHPoolUtil, type Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { MIGRATIONS } from "./migrations.gen";
import * as core from "./core";

declare const APP_VERSION: string;
declare const UPDATE_TEST: boolean;

type Engine = "opfs-sahpool" | "memory+indexeddb";
const FILE = "/baseline.db";
let sqlite3: Sqlite3Static;
let db: Database | null = null;
let pool: SAHPoolUtil | null = null;
let engine: Engine;
let fallbackReason: string | null = null;

// --- IndexedDB fallback store -----------------------------------------------------------------------------------
const idb = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open("baseline-pwa-fallback", 1); r.onupgradeneeded = () => r.result.createObjectStore("db"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function idbGet(): Promise<Uint8Array | null> {
  const d = await idb();
  return new Promise((res, rej) => { const q = d.transaction("db").objectStore("db").get("main"); q.onsuccess = () => res((q.result as Uint8Array | undefined) ?? null); q.onerror = () => rej(q.error); });
}
async function idbPut(bytes: Uint8Array) {
  const d = await idb();
  return new Promise<void>((res, rej) => { const tx = d.transaction("db", "readwrite"); tx.objectStore("db").put(bytes, "main"); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}

function deserializeInto(target: Database, bytes: Uint8Array) {
  const p = sqlite3.wasm.allocFromTypedArray(bytes);
  const c = sqlite3.capi;
  const rc = c.sqlite3_deserialize(target, "main", p, bytes.length, bytes.length, c.SQLITE_DESERIALIZE_FREEONCLOSE | c.SQLITE_DESERIALIZE_RESIZEABLE);
  target.checkRc(rc);
}

const migrations = () => [...MIGRATIONS, ...core.POC_MIGRATIONS, ...(UPDATE_TEST ? [core.UPDATE_TEST_MIGRATION] : [])];

async function open() {
  sqlite3 ??= await sqlite3InitModule();
  // After a reload the previous worker may still hold the files for a moment: retry briefly before giving up.
  for (let attempt = 0; !pool && !fallbackReason; attempt++) {
    try {
      // forceReinitIfPreviouslyFailed exists at runtime (3.54) but is missing from the package's type definitions.
      const opts = { name: "baseline-sahpool", directory: ".baseline-db", initialCapacity: 6, preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true };
      pool = await sqlite3.installOpfsSAHPoolVfs(opts as Parameters<Sqlite3Static["installOpfsSAHPoolVfs"]>[0]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Only a missing API justifies the fallback. A locked pool (another window) must not silently start an empty database.
      if (/Missing required OPFS APIs|too old/i.test(msg)) { fallbackReason = msg; break; }
      if (attempt >= 15) throw new Error(`Storage could not be opened (is Baseline open in another window?): ${msg}`);
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  if (pool) { db = new pool.OpfsSAHPoolDb(FILE); engine = "opfs-sahpool"; }
  else {
    db = new sqlite3.oo1.DB(":memory:", "c"); engine = "memory+indexeddb";
    const saved = await idbGet();
    if (saved) deserializeInto(db, saved);
  }
  db.exec("PRAGMA foreign_keys = ON");
  const applied = core.migrate(db, migrations());
  core.ensureCreated(db, APP_VERSION);
  await persist();
  return applied;
}
const need = () => { if (!db) throw new Error("The database is closed."); return db; };
async function persist() { if (engine === "memory+indexeddb" && db) await idbPut(sqlite3.capi.sqlite3_js_db_export(db)); }

function exportBytes(): Uint8Array {
  const d = need();
  return engine === "opfs-sahpool" ? pool!.exportFile(FILE) : sqlite3.capi.sqlite3_js_db_export(d);
}

/** Replaces the database with `bytes` after checking it in memory first; the current file is kept until then. */
async function importBytes(bytes: Uint8Array) {
  // A database from the Windows app may be marked as WAL (header bytes 18-19 = 2). The browser storage has no WAL;
  // the export already checkpointed and switched it to DELETE, so marking it as a rollback-journal file is safe.
  if (bytes.length > 100 && bytes[18] === 2 && bytes[19] === 2) { bytes = bytes.slice(); bytes[18] = 1; bytes[19] = 1; }
  const probe = new sqlite3.oo1.DB(":memory:", "c");
  try {
    deserializeInto(probe, bytes);
    const problem = core.verifyImported(probe);
    if (problem) throw new Error(problem);
  } finally { probe.close(); }
  need().close(); db = null;
  if (engine === "opfs-sahpool") await pool!.importDb(FILE, bytes);
  else await idbPut(bytes);
  return open();
}

type Req = { id: number; cmd: string; args?: Record<string, unknown> };
const handlers: Record<string, (a: Record<string, unknown>) => unknown> = {
  async open() {
    const applied = db ? [] : await open();
    return { engine, fallbackReason, sqlite: sqlite3.version.libVersion, appliedNow: applied, ...core.info(need()) };
  },
  info: () => ({ engine, fallbackReason, sqlite: sqlite3.version.libVersion, ...core.info(need()) }),
  launch: (a) => core.recordLaunch(need(), a as unknown as core.Launch),
  selfTest: () => core.selfTest(need()),
  logWeight: (a) => core.logWeight(need(), a as never),
  weights: () => core.weights(need()),
  search: (a) => core.searchGeneric(String(a.q)),
  logFood: (a) => core.logFood(need(), a as never),
  diary: (a) => core.diary(need(), String(a.date)),
  updateEntry: (a) => core.updateEntry(need(), String(a.id), Number(a.grams), Date.now()),
  deleteEntry: (a) => core.deleteEntry(need(), String(a.id)),
  applyRoutine: (a) => core.applyDemoRoutine(need(), a as never),
  supplement: (a) => core.recordSupplement(need(), a as never),
  supplementState: (a) => core.supplementState(need(), String(a.date)),
  cacheProduct: (a) => core.cacheProduct(need(), String(a.code), a.record ?? null, Date.now()),
  cachedProduct: (a) => core.cachedProduct(need(), String(a.code)),
  fingerprint: () => core.fingerprint(need()),
  exportDb: () => exportBytes(),
  importDb: (a) => importBytes(a.bytes as Uint8Array),
  /** Before an update: every earlier message has finished; close so nothing is written while the app reloads. */
  close: () => { db?.close(); db = null; return true; },
};
const WRITES = new Set(["launch", "logWeight", "logFood", "updateEntry", "deleteEntry", "applyRoutine", "supplement", "cacheProduct"]);

let queue = Promise.resolve();
self.onmessage = (ev: MessageEvent<Req>) => {
  const { id, cmd, args } = ev.data;
  // Strictly one command at a time, including the async ones.
  queue = queue.then(async () => {
    try {
      const h = handlers[cmd];
      if (!h) throw new Error(`Unknown command ${cmd}`);
      const result = await h(args ?? {});
      if (WRITES.has(cmd)) await persist();
      (self as unknown as Worker).postMessage({ id, ok: true, result });
    } catch (e) {
      (self as unknown as Worker).postMessage({ id, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  });
};
