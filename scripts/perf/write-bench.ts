/**
 * Sync write path: time and native memory of writing FICTIONAL heart-rate batches through writeBatch, as a sync does
 * (one day per batch). Run with --expose-gc so a forced GC at the end shows what is retained vs. merely unreclaimed.
 *   node --expose-gc --import tsx scripts/perf/write-bench.ts [--days 20] [--step 3]
 */
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const DAYS = Number(arg("days", "20")), STEP_MS = Number(arg("step", "3")) * 1000;
const home = mkdtempSync(path.join(os.tmpdir(), "baseline-wb-"));
const { openDatabase } = await import("../../src/server/db/client");
const { writeBatch } = await import("../../src/server/store");
const { emptyBatch } = await import("../../src/server/providers/google/normalize");
const db = openDatabase(path.join(home, "wb.db"));
const band = { provider: "google" as const, platform: "FITBIT", deviceName: "Band (fictional)" };
const mb = () => Math.round(process.memoryUsage().rss / 1e6);
const t0 = performance.now(), rss0 = mb();
let rows = 0, peak = rss0;
const day0 = Date.parse("2026-01-01T00:00:00Z");
for (let d = 0; d < DAYS; d++) {
  const b = emptyBatch();
  for (let t = day0 + d * 86_400_000; t < day0 + (d + 1) * 86_400_000; t += STEP_MS) b.hr.push({ source: band, tMs: t, utcOffsetS: 3600, bpm: 60 + (t % 40), motion: null });
  rows += writeBatch(db, b, null).hr;
  peak = Math.max(peak, mb());
}
const ms = performance.now() - t0, before = mb();
(globalThis as { gc?: () => void }).gc?.();
console.log(`${rows.toLocaleString("en")} HR rows in ${DAYS} batches: ${(ms / 1000).toFixed(1)} s (${Math.round(rows / (ms / 1000)).toLocaleString("en")} rows/s) · RSS start ${rss0} MB, peak ${peak} MB, end ${before} MB, after GC ${mb()} MB`);
db.$client.close();
rmSync(home, { recursive: true, force: true });
