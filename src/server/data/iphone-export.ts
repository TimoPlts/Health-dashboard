import Database from "better-sqlite3";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { encryptBackup } from "@/lib/backup-crypto";

/**
 * Migration file for the iPhone PWA (feasibility, docs/PWA_FEASIBILITY.md §Migration): an encrypted copy of the
 * Windows database that the PWA restores like its own backup (backup-crypto@1, kind "sqlite").
 *
 * The schema is identical (the PWA runs the same migrations), so no conversion is needed. The copy is made with
 * SQLite's online backup API (consistent while the service runs), then prepared:
 *  - provider tokens and keys are removed (they are encrypted with this PC's key and useless elsewhere; the phone
 *    signs in to Google itself). Which Google Health account the data belongs to is kept, so the phone refuses to
 *    sync a different account into it;
 *  - raw provider responses and heart-rate samples are removed unless `full` (large, and Google data can be synced
 *    again; everything you entered yourself stays: weigh-ins, phases, foods, diary, recipes, meals, routines,
 *    supplements, goals and settings, journal, workout labels);
 *  - the PWA's migration record is added, and the journal mode set to DELETE (the browser storage has no WAL).
 * The plain copy exists only inside `workDir` (in BASELINE_HOME) and is deleted before this returns.
 */
export interface IphoneExport { file: Uint8Array; tables: number; rows: Record<string, number>; plainBytes: number }

const DROP_UNLESS_FULL = ["raw_pages", "heart_rate_samples"] as const;
const COUNT = ["observations", "weight_phases", "foods", "diary_entries", "recipe_items", "routines", "supplements", "supplement_logs", "habit_entries", "workout_annotations", "settings"] as const;

export async function buildIphoneExport(sourceDb: string, workDir: string, passphrase: string, opts: { full?: boolean; migrationsDir?: string; now?: Date } = {}): Promise<IphoneExport> {
  const copy = path.join(workDir, `iphone-export-${process.pid}-${Date.now()}.db`);
  const src = new Database(sourceDb, { readonly: true, fileMustExist: true });
  try { await src.backup(copy); } finally { src.close(); }
  try {
    const db = new Database(copy);
    try {
      db.pragma("journal_mode = DELETE");
      db.exec("UPDATE provider_connections SET enc_access_token = NULL, enc_refresh_token = NULL, enc_api_key = NULL, access_expires_at = NULL, status = 'disconnected', last_error = NULL");
      if (!opts.full) for (const t of DROP_UNLESS_FULL) db.exec(`DELETE FROM ${t}`);
      const dir = opts.migrationsDir ?? path.resolve("src/server/db/migrations");
      const tags = (JSON.parse(readFileSync(path.join(dir, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] }).entries.map((e) => e.tag);
      db.exec("CREATE TABLE IF NOT EXISTS pwa_migrations (tag text PRIMARY KEY NOT NULL, applied_at integer NOT NULL)");
      const ins = db.prepare("INSERT OR IGNORE INTO pwa_migrations (tag, applied_at) VALUES (?, ?)");
      const now = (opts.now ?? new Date()).getTime();
      for (const t of tags) ins.run(t, now);
      db.exec("VACUUM");
      const rows = Object.fromEntries(COUNT.map((t) => [t, (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n]));
      const tables = (db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get() as { n: number }).n;
      db.close();
      const plain = readFileSync(copy);
      const file = await encryptBackup(new Uint8Array(plain), passphrase, { kind: "sqlite", meta: { source: "windows", full: !!opts.full }, now: opts.now });
      return { file, tables, rows, plainBytes: plain.length };
    } finally { if (db.open) db.close(); }
  } finally {
    rmSync(copy, { force: true });
    rmSync(`${copy}-journal`, { force: true });
  }
}
