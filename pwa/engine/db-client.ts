/**
 * Browser replacement for src/server/db/client.ts (swapped in at build time, and by vitest.pwa.config.ts to run the
 * Windows integration tests against SQLite WASM). Same exports: `openDatabase`, `db`, type `DB`.
 *
 * The database is SQLite WASM behind the better-sqlite3-compatible facade (./sqlite), so Drizzle's better-sqlite3
 * driver and every query run unchanged. Migrations are Baseline's own SQL files (unchanged), recorded in
 * `pwa_migrations` (the Windows app records them in drizzle's own table; the iPhone export writes both).
 */
import sqlite3InitModule, { type Database as WasmDb, type Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "../../src/server/db/schema";
import { Database } from "./sqlite";
import { MIGRATIONS } from "#migrations";

/**
 * The same type as on Windows (src/server/db/client): the shared server code is typed against it. At runtime $client is
 * the better-sqlite3-compatible facade (./sqlite), which provides every call the shared code makes (parity tests).
 */
export type DB = import("../../src/server/db/client").DB;
export type Migration = { tag: string; sql: string };

/**
 * SQLite is initialised explicitly (no top-level await): in a module worker, a top-level await lets messages arrive
 * before the message handler exists, and they are lost. The worker calls this in "open"; tests in a setup file.
 */
let sqlite3: Sqlite3Static | null = null;
export async function initSqlite(): Promise<Sqlite3Static> { sqlite3 ??= await sqlite3InitModule(); return sqlite3; }
export function sqliteApi(): Sqlite3Static { if (!sqlite3) throw new Error("SQLite is not initialised"); return sqlite3; }

/** Applies missing migrations in order, each in its own transaction. Returns the tags applied now. */
export function migrate(client: Database, migrations: readonly Migration[], now = Date.now()): string[] {
  client.exec("CREATE TABLE IF NOT EXISTS pwa_migrations (tag text PRIMARY KEY NOT NULL, applied_at integer NOT NULL)");
  const done = new Set((client.prepare("SELECT tag FROM pwa_migrations").all() as { tag: string }[]).map((r) => r.tag));
  const applied: string[] = [];
  for (const m of migrations) {
    if (done.has(m.tag)) continue;
    client.transaction(() => {
      client.exec(m.sql); // drizzle's "--> statement-breakpoint" markers are SQL comments
      client.prepare("INSERT INTO pwa_migrations (tag, applied_at) VALUES (?, ?)").run(m.tag, now);
    })();
    applied.push(m.tag);
  }
  return applied;
}

/** Wraps an open SQLite WASM database (OPFS or memory) as Baseline's DB, applying pending migrations. */
export function wrap(wasm: WasmDb, extra: readonly Migration[] = []): DB {
  const client = new Database(wasm);
  client.pragma("foreign_keys = ON");
  migrate(client, [...MIGRATIONS, ...extra]);
  const d = drizzle(client as never, { schema });
  (d as unknown as { $client: Database }).$client = client;
  return d as unknown as DB;
}

/** `":memory:"` only (tests); the app opens its OPFS database in the worker and calls `setDb`. */
export function openDatabase(file: string): DB {
  if (file !== ":memory:") throw new Error(`openDatabase(${file}): the PWA opens its database in the worker`);
  return wrap(new (sqliteApi().oo1.DB)(":memory:", "c"));
}

let current: DB | null = null;
export function setDb(d: DB | null) { current = d; }
export function db(): DB {
  if (!current) throw new Error("The database is not open.");
  return current;
}
