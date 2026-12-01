/**
 * The Baseline engine in the browser: one dedicated worker that owns the database and runs Baseline's shared server
 * code (pages, API route handlers, sync) against it.
 *
 * Storage: SQLite (official WASM build) on the Origin Private File System via "opfs-sahpool" (proven on the iPhone
 * in the feasibility tests). Safety rules:
 *  - one engine per origin: a Web Lock is held for the worker's lifetime. A second tab or app instance gets
 *    "open elsewhere" and never opens a second connection;
 *  - an existing database that fails to open is reported with its error and recovery options, never replaced by an
 *    empty one. The in-memory fallback is used only when the OPFS APIs are missing, and is disclosed;
 *  - commands run strictly one at a time (a queue), so writes are serialised and a "close" before an update always
 *    runs after the last write.
 */
import { initSqlite, sqliteApi, wrap, setDb, db, type DB } from "./db-client";
import { setEnv } from "./platform/env";
import { RedirectSignal, NotFoundSignal } from "./platform/next";
import { render } from "./rsc";
import { PAGES, APIS, match } from "./routes.gen";
import { setGoogleToken, googleTokenValid, forgetGoogleToken, getGoogleAccessToken } from "./platform/connections";
import { onSyncProgress } from "./platform/sync-run";
import { GoogleHealthClient } from "../../src/server/providers/google/client";
import { HttpError } from "../../src/server/http";

declare const APP_VERSION: string;
type Sqlite = ReturnType<typeof sqliteApi>;
type SAHPool = Awaited<ReturnType<Sqlite["installOpfsSAHPoolVfs"]>>;
const FILE = "/baseline.db";
const POOL = { name: "baseline-app", directory: ".baseline-app-db", initialCapacity: 8 };

let pool: SAHPool | null = null;
let engine: "opfs-sahpool" | "memory" | null = null;
let fallbackReason: string | null = null;
let lockRelease: (() => void) | null = null;

const PWA_MIGRATIONS = [{ tag: "p001_pwa_meta", sql: "CREATE TABLE IF NOT EXISTS pwa_meta (key text PRIMARY KEY NOT NULL, value text NOT NULL);" }];

/** Holds an exclusive Web Lock for the worker's lifetime; resolves false if another instance holds it. */
function acquireLock(): Promise<boolean> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    void locks.request("baseline-engine", { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(false); return; }
      resolve(true);
      return new Promise<void>((release) => { lockRelease = release; });
    });
  });
}

async function open(): Promise<{ engine: string; fallbackReason: string | null; created: boolean }> {
  const sqlite = await initSqlite();
  if (!(await acquireLock())) throw Object.assign(new Error("Baseline is already open in another window or tab. Close it there and try again."), { code: "locked" });
  for (let attempt = 0; !pool && !fallbackReason; attempt++) {
    try {
      const opts = { ...POOL, preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true };
      pool = await sqlite.installOpfsSAHPoolVfs(opts as Parameters<Sqlite["installOpfsSAHPoolVfs"]>[0]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/Missing required OPFS APIs|too old/i.test(msg)) { fallbackReason = msg; break; }
      // After a reload the previous worker may hold the files for a moment.
      if (attempt >= 15) throw Object.assign(new Error(`The database storage could not be opened: ${msg}`), { code: "storage" });
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  const existed = pool ? pool.getFileNames().includes(FILE) : false;
  let d: DB;
  try {
    d = pool ? wrap(new pool.OpfsSAHPoolDb(FILE), PWA_MIGRATIONS) : wrap(new sqlite.oo1.DB(":memory:", "c"), PWA_MIGRATIONS);
  } catch (e) {
    // Never fall back to an empty database when an existing one fails to open.
    throw Object.assign(new Error(`Your database could not be opened (${e instanceof Error ? e.message : String(e)}). It has not been changed.`), { code: existed ? "corrupt" : "storage" });
  }
  engine = pool ? "opfs-sahpool" : "memory";
  setDb(d);
  return { engine, fallbackReason, created: !existed };
}

function settingsEnv() {
  // The home time zone stays the device's; the first Google import goes back `backfillDays` (Settings; default 365).
  let backfill = 365;
  try { backfill = Number(db().$client.prepare("SELECT value FROM pwa_meta WHERE key = 'backfillDays'").pluck().get()) || 365; } catch { /* default */ }
  setEnv({ APP_BASE_URL: self.location.origin, BACKFILL_DAYS: Math.min(3650, Math.max(1, backfill)) });
}

/** Renders a page of Baseline (src/app/**​/page.tsx, unchanged) for the app shell. */
async function page(url: string) {
  const u = new URL(url, self.location.origin);
  const m = match(PAGES, u.pathname);
  if (!m) return { notFound: true as const };
  const searchParams: Record<string, string | string[]> = {};
  for (const [k, v] of u.searchParams) searchParams[k] = k in searchParams ? ([] as string[]).concat(searchParams[k]!, v) : v;
  try {
    const element = await (m.mod.default as (p: unknown) => unknown)({ searchParams: Promise.resolve(searchParams), params: Promise.resolve(m.params) });
    const title = (m.mod.metadata as { title?: string } | undefined)?.title ?? "Baseline";
    return { wire: await render(element, u.pathname), title };
  } catch (e) {
    if (e instanceof RedirectSignal) return { redirect: e.url };
    if (e instanceof NotFoundSignal) return { notFound: true as const };
    throw e;
  }
}

/** Calls an API route handler (src/app/api/**​/route.ts, unchanged) as if it had come over HTTP. */
async function api(a: { url: string; method: string; headers: [string, string][]; body: ArrayBuffer | null }) {
  const u = new URL(a.url, self.location.origin);
  const m = match(APIS, u.pathname);
  if (!m) return { status: 404, headers: [["content-type", "application/json"]], body: JSON.stringify({ error: "Not found" }) };
  const handler = m.mod[a.method.toUpperCase()] as ((req: Request, ctx: unknown) => Promise<Response>) | undefined;
  if (!handler) return { status: 405, headers: [], body: "" };
  const h = new Headers(a.headers);
  h.set("origin", self.location.origin); h.set("host", u.host); h.set("sec-fetch-site", "same-origin");
  const req = new Request(u.href, { method: a.method, headers: h, body: a.body && !/^(GET|HEAD)$/i.test(a.method) ? a.body : undefined });
  const res = await handler(req, { params: Promise.resolve(m.params) });
  const body = await res.arrayBuffer();
  return { status: res.status, headers: [...res.headers.entries()], body };
}

/**
 * Replaces the database with `bytes` (a whole SQLite file: a decrypted backup or a Windows migration file). The new
 * file is checked in memory first (integrity, Baseline tables); only then is the current database closed and
 * replaced, and the result reopened and migrated. On any failure before the swap, nothing has changed.
 */
async function restore(input: Uint8Array) {
  const sqlite = sqliteApi();
  let bytes = input;
  // A Windows database may be marked WAL (header bytes 18-19 = 2); the export checkpointed it, so mark it rollback-journal.
  if (bytes.length > 100 && bytes[18] === 2 && bytes[19] === 2) { bytes = bytes.slice(); bytes[18] = 1; bytes[19] = 1; }
  const probe = new sqlite.oo1.DB(":memory:", "c");
  try {
    const p = sqlite.wasm.allocFromTypedArray(bytes);
    probe.checkRc(sqlite.capi.sqlite3_deserialize(probe, "main", p, bytes.length, bytes.length, sqlite.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite.capi.SQLITE_DESERIALIZE_RESIZEABLE));
    if (String(probe.selectValue("PRAGMA integrity_check")) !== "ok") throw new Error("The database in this file is damaged.");
    const tables = new Set(probe.selectValues("SELECT name FROM sqlite_master WHERE type = 'table'") as string[]);
    for (const t of ["observations", "diary_entries", "settings", "foods"]) if (!tables.has(t)) throw new Error("This file does not contain a Baseline database.");
  } catch (e) {
    throw new Error(e instanceof Error && /damaged|does not contain/.test(e.message) ? e.message : "This file is not a readable Baseline database.");
  } finally { probe.close(); }
  if (!pool) throw new Error("Restoring needs the OPFS storage, which this browser does not provide.");
  db().$client.close(); setDb(null);
  await pool.importDb(FILE, bytes);
  setDb(wrap(new pool.OpfsSAHPoolDb(FILE), PWA_MIGRATIONS));
  const count = (t: string) => Number(db().$client.prepare(`SELECT count(*) AS n FROM ${t}`).pluck().get());
  return { observations: count("observations"), diary: count("diary_entries"), foods: count("foods") };
}

type Req = { id: number; cmd: string; args?: Record<string, unknown> };
const handlers: Record<string, (a: Record<string, unknown>) => unknown> = {
  async open() { const r = await open(); settingsEnv(); return { ...r, version: APP_VERSION, sqlite: sqliteApi().version.libVersion }; },
  page: (a) => page(String(a.url)),
  api: (a) => api(a as never),
  restore: (a) => restore(a.bytes as Uint8Array),
  /** The whole database file, for an encrypted backup (made on the page). Consistent: no command is running. */
  exportDb: () => {
    const d = db();
    return pool ? pool.exportFile(FILE) : sqliteApi().capi.sqlite3_js_db_export((d.$client as unknown as { wasm: never }).wasm);
  },
  setMeta: (a) => { db().$client.prepare("INSERT INTO pwa_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(a.key), String(a.value)); settingsEnv(); return true; },
  /** Delete everything Baseline stores (only after the explicit confirmation in Settings), then start empty. */
  deleteAll: () => {
    forgetGoogleToken();
    db().$client.close(); setDb(null);
    if (pool) { pool.unlink(FILE); setDb(wrap(new pool.OpfsSAHPoolDb(FILE), PWA_MIGRATIONS)); }
    else setDb(wrap(new (sqliteApi().oo1.DB)(":memory:", "c"), PWA_MIGRATIONS));
    return true;
  },
  /** Google access token from the page's sign-in: kept in memory only (platform/connections). */
  googleToken: async (a) => {
    // Ask Google Health which account this is before anything is synced (the same check as the Windows connect).
    const t = a as { accessToken: string; expiresInS: number; scope: string };
    let userId = "";
    try {
      const id = await new GoogleHealthClient(async () => t.accessToken).getIdentity();
      userId = String(id.healthUserId ?? id.name ?? "");
    } catch (e) {
      if (e instanceof HttpError && e.bodySnippet.includes("ACCOUNT_NOT_LINKED")) throw Object.assign(new Error("This Google account is not linked to Google Health yet. Open the Google Health (Fitbit) app on your phone with this account first."), { code: "not_linked" });
      throw Object.assign(new Error(`Google did not confirm the account (${e instanceof Error ? e.message.slice(0, 120) : "error"}). Try again.`), { code: "identity" });
    }
    setGoogleToken(db(), { ...t, userId });
    return true;
  },
  googleTokenValid: () => googleTokenValid(),
  googleTokenForRevoke: async () => (googleTokenValid() ? getGoogleAccessToken(db()) : null),
  googleForget: () => { forgetGoogleToken(); return true; },
  info: () => ({ engine, fallbackReason, bytes: Number(db().$client.pragma("page_count", { simple: true })) * Number(db().$client.pragma("page_size", { simple: true })) }),
  /** Before an update or a restore: every earlier command has finished; close so nothing is written meanwhile. */
  close: () => { try { db().$client.close(); } catch { /* not open */ } setDb(null); lockRelease?.(); return true; },
};

// Sync progress lines (stream names, counts, errors; never values) go to the page as they happen.
onSyncProgress((line) => (self as unknown as Worker).postMessage({ type: "sync-progress", line }));

let queue: Promise<unknown> = Promise.resolve();
self.onmessage = (ev: MessageEvent<Req>) => {
  const { id, cmd, args } = ev.data;
  queue = queue.then(async () => {
    try {
      const h = handlers[cmd];
      if (!h) throw new Error(`Unknown command ${cmd}`);
      const result = await h(args ?? {});
      (self as unknown as Worker).postMessage({ id, ok: true, result });
    } catch (e) {
      (self as unknown as Worker).postMessage({ id, ok: false, error: e instanceof Error ? e.message : String(e), code: (e as { code?: string }).code ?? null });
    }
  });
};
