/**
 * Fixture for the PWA tests: a FICTIONAL Windows database (the demo seed, 60 days), turned into the encrypted
 * Windows → iPhone migration file by the real export code. Written to test-results (git-ignored); the temporary
 * database is deleted.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildIphoneExport } from "../../src/server/data/iphone-export";

export const FIXTURE = path.resolve("test-results/app-pwa-fixture/windows-export.baseline-backup");
export const FIXTURE_PASS = "fictional migration passphrase";

export default async function globalSetup() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "baseline-app-pwa-"));
  try {
    const db = path.join(tmp, "demo.db");
    execFileSync(process.execPath, ["--max-old-space-size=1536", "--import", "tsx", "scripts/seed-demo.ts"], { env: { ...process.env, SEED_FILE: db }, stdio: "pipe", timeout: 300_000 });
    const r = await buildIphoneExport(db, tmp, FIXTURE_PASS, { full: true });
    mkdirSync(path.dirname(FIXTURE), { recursive: true });
    writeFileSync(FIXTURE, r.file);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
