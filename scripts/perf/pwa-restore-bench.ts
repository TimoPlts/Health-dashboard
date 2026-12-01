/**
 * PWA storage benchmark on FICTIONAL data (Chromium, so indicative only; the iPhone is measured with the device
 * checklist). Seeds a temporary Windows-style database, makes the iPhone migration file (slim and full), restores each
 * into the PWA through its own UI, and reports restore time, database size and the page's JS heap. Bounded: run under
 * a heap cap and timeout; everything is deleted afterwards.
 *   npx tsx pwa/build.ts --out pwa/dist && node --max-old-space-size=2048 --import tsx scripts/perf/pwa-restore-bench.ts [--days 365]
 */
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildIphoneExport } from "../../src/server/data/iphone-export";

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const DAYS = arg("days", "365");
const tmp = mkdtempSync(path.join(os.tmpdir(), "baseline-pwa-bench-"));
const PASS = "fictional benchmark passphrase";
const server = spawn(process.execPath, ["--import", "tsx", "pwa/serve.ts", "--port", "3310", "--dir", "pwa/dist"], { stdio: "ignore" });
try {
  const db = path.join(tmp, "windows.db");
  execFileSync(process.execPath, ["--max-old-space-size=1536", "--import", "tsx", "scripts/seed-demo.ts"], { env: { ...process.env, SEED_STRESS: "1", SEED_DAYS: DAYS, SEED_HR_STEP_S: "300", SEED_FILE: db }, stdio: "pipe", timeout: 600_000 });
  console.log(`fictional source: ${DAYS} days, ${(statSync(db).size / 1e6).toFixed(1)} MB`);
  const browser = await chromium.launch();
  for (const full of [false, true]) {
    const r = await buildIphoneExport(db, tmp, PASS, { full });
    const file = path.join(tmp, `m-${full}.baseline-backup`);
    writeFileSync(file, r.file);
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    await ctx.addInitScript(() => { Object.defineProperty(navigator, "canShare", { value: undefined }); });
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:3310/Health-dashboard/");
    await page.getByText("SQLite (OPFS, opfs-sahpool)").waitFor();
    const bk = page.getByRole("region", { name: "Backup and restore" });
    await bk.getByLabel("Backup passphrase").fill(PASS);
    const t0 = Date.now();
    await bk.getByLabel("Backup file").setInputFiles(file);
    await page.getByText(/^Restored\./).waitFor({ timeout: 240_000 });
    const ms = Date.now() - t0;
    const size = await page.getByRole("region", { name: "Database operations" }).locator(".row", { hasText: "Database size" }).textContent();
    const heap = await page.evaluate(() => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0);
    const t1 = Date.now();
    await page.reload();
    await page.getByText("SQLite (OPFS, opfs-sahpool)").waitFor();
    await page.getByText(/Weigh-in days\d+/).waitFor();
    const reopen = Date.now() - t1;
    console.log(`${full ? "full" : "slim"}: file ${(r.file.length / 1e6).toFixed(1)} MB (plain ${(r.plainBytes / 1e6).toFixed(1)} MB) · restore incl. PBKDF2 ${(ms / 1000).toFixed(1)} s · ${size?.replace("Database size", "database ")} · page heap ${(heap / 1e6).toFixed(0)} MB · relaunch ${(reopen / 1000).toFixed(1)} s`);
    await ctx.close();
  }
  await browser.close();
} finally {
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
