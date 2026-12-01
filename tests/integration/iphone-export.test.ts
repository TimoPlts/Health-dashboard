import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { openDatabase } from "@/server/db/client";
import { logMorningWeight } from "@/server/weight";
import { createSupplement, recordSupplement } from "@/server/supplements";
import { buildIphoneExport } from "@/server/data/iphone-export";
import { decryptBackup } from "@/lib/backup-crypto";
import * as core from "../../pwa/src/db/core";

// FICTIONAL data. A Windows-app database (WAL mode, real migrations) → encrypted migration file → opened the way the
// PWA opens it (SQLite WASM, header fix, verify, migrate).
const PASS = "fictional migration passphrase";
const TODAY = "2026-03-18", NOW = Date.parse("2026-03-18T08:00:00Z");
let home: string;
beforeEach(() => { home = mkdtempSync(path.join(os.tmpdir(), "baseline-iphone-export-")); });
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("Windows → iPhone PWA migration file", () => {
  it("keeps what you entered, drops tokens and re-syncable bulk data, and opens in the PWA unchanged", async () => {
    const file = path.join(home, "windows.db");
    const win = openDatabase(file);
    logMorningWeight(win, { date: TODAY, kg: 71.3, today: TODAY, nowMs: NOW, tz: "Europe/Brussels", fbOffsetS: 3600 });
    const s = createSupplement(win, { name: "Creatine (fictional)", brand: null, dose: 5, unit: "g", timeOfDay: "morning", note: null, weekdays: [0, 1, 2, 3, 4, 5, 6], nutrients: null, countNutrients: false }, NOW - 86_400_000);
    recordSupplement(win, { supplementId: (s as { id: string }).id, date: TODAY, status: "taken" }, "Europe/Brussels", NOW);
    win.$client.exec(`INSERT INTO provider_connections (provider, status, enc_access_token, updated_at) VALUES ('google', 'connected', 'fictional-encrypted-token', ${NOW});
      INSERT INTO raw_pages (provider, resource, request_key, fetched_at, http_status, body_sha256, body_gz) VALUES ('google', 'x', 'k', ${NOW}, 200, 'abc', x'00');
      INSERT INTO sources (provider, key) VALUES ('google', 'fictional-band');
      INSERT INTO heart_rate_samples (source_id, t_ms, bpm) SELECT id, ${NOW}, 60 FROM sources WHERE key = 'fictional-band';`);
    // the service keeps running: the export must work on a live WAL database
    const r = await buildIphoneExport(file, home, PASS, { now: new Date(NOW) });
    win.$client.close();
    expect(readdirSync(home).filter((f) => f.startsWith("iphone-export-"))).toEqual([]); // plain copy deleted
    expect(r.rows).toMatchObject({ observations: 1, supplements: 1, supplement_logs: 1 });
    expect(new TextDecoder("latin1").decode(r.file)).not.toContain("Creatine");

    const { payload, header } = await decryptBackup(r.file, PASS);
    expect(header.kind).toBe("sqlite");
    const bytes = payload.slice();
    if (bytes[18] === 2 && bytes[19] === 2) { bytes[18] = 1; bytes[19] = 1; } // same fix as the PWA worker
    const sqlite3 = await sqlite3InitModule();
    const db = new sqlite3.oo1.DB(":memory:", "c");
    const p = sqlite3.wasm.allocFromTypedArray(bytes);
    db.checkRc(sqlite3.capi.sqlite3_deserialize(db, "main", p, bytes.length, bytes.length, sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE));
    expect(core.verifyImported(db)).toBeNull();
    const dir = path.resolve("src/server/db/migrations");
    const migrations = (JSON.parse(readFileSync(path.join(dir, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] }).entries.map((e) => ({ tag: e.tag, sql: readFileSync(path.join(dir, `${e.tag}.sql`), "utf8") }));
    expect(core.migrate(db, [...migrations, ...core.POC_MIGRATIONS])).toEqual(["p001_pwa_meta", "p002_update_check"]); // Baseline's own: already applied
    // Secrets are gone; the account binding stays (the phone refuses a different Google account).
    expect(db.selectValue("SELECT count(*) FROM provider_connections WHERE enc_access_token IS NOT NULL OR enc_refresh_token IS NOT NULL OR enc_api_key IS NOT NULL")).toBe(0);
    expect(db.selectValue("SELECT status FROM provider_connections WHERE provider = 'google'")).toBe("disconnected");
    expect(db.selectValue("SELECT count(*) FROM raw_pages")).toBe(0);
    expect(db.selectValue("SELECT count(*) FROM heart_rate_samples")).toBe(0);
    expect(core.weights(db)).toMatchObject({ days: 1, latest: { date: TODAY, weightKg: 71.3 } });
    expect(db.selectValue("SELECT status FROM supplement_logs")).toBe("taken");
    // and the PWA can keep logging into it
    expect(core.logWeight(db, { date: TODAY, kg: 71.1, today: TODAY, nowMs: NOW + 1000, offsetS: 3600 })).toMatchObject({ ok: true });
  });
});
