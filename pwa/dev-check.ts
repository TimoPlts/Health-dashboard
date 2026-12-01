/**
 * Development check of the full PWA on FICTIONAL data (Chromium; not proof of iPhone behaviour). Seeds a temporary
 * demo database, turns it into the Windows → iPhone migration file, restores it into the app, opens every page and
 * reports errors. Bounded: heap caps, a timeout per page, everything temporary is deleted.
 *   npx tsx pwa/build-app.ts && node --max-old-space-size=2048 --import tsx pwa/dev-check.ts [--shots <dir>] [--only /path]
 */
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildIphoneExport } from "../src/server/data/iphone-export";
import { decryptBackup } from "../src/lib/backup-crypto";

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const SHOTS = arg("shots");
const ONLY = arg("only");
const PORT = 3330, BASE = `http://127.0.0.1:${PORT}/Health-dashboard/`;
const PAGES = ["/", "/health", "/sleep", "/monitor", "/body", "/timeline", "/metric/hrv", "/training", "/training/plan", "/cardio",
  "/nutrition", "/nutrition/foods", "/nutrition/trends", "/nutrition/routines", "/nutrition/supplements",
  "/progress", "/weight", "/weight/history", "/calendar", "/trends", "/reports", "/goals", "/journal", "/settings"];

const tmp = mkdtempSync(path.join(os.tmpdir(), "baseline-devcheck-"));
const srv = spawn(process.execPath, ["--import", "tsx", "pwa/serve.ts", "--port", String(PORT), "--dir", "pwa/dist-app"], { stdio: "ignore" });
try {
  const file = path.join(tmp, "demo.db");
  console.log("seeding fictional demo database…");
  execFileSync(process.execPath, ["--max-old-space-size=1536", "--import", "tsx", "scripts/seed-demo.ts"], { env: { ...process.env, SEED_FILE: file }, stdio: "pipe", timeout: 300_000 });
  console.log("making the migration file…");
  const pass = "fictional dev-check passphrase";
  const exp = await buildIphoneExport(file, tmp, pass, { full: true });
  const { payload } = await decryptBackup(exp.file, pass);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, colorScheme: "dark", serviceWorkers: "block" }); // pages only; offline is tested separately
  await ctx.route("**/__fixture.db", (r) => r.fulfill({ body: Buffer.from(payload), contentType: "application/octet-stream" }));
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message.slice(0, 300)}`));
  console.log("opening the app…");
  await page.goto(BASE);
  await page.waitForFunction(() => !document.body.innerText.includes("Opening Baseline"), null, { timeout: 30_000 });
  const restored = await page.evaluate(async () => {
    const bytes = new Uint8Array(await (await fetch("__fixture.db")).arrayBuffer());
    const call = (window as unknown as { __baselineEngine: (c: string, a: unknown) => Promise<unknown> }).__baselineEngine;
    return Promise.race([call("restore", { bytes }), new Promise((_, rej) => setTimeout(() => rej(new Error("restore: no answer in 60 s")), 60_000))]);
  });
  console.log("restored fictional data:", JSON.stringify(restored));
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const p of ONLY ? [ONLY] : PAGES) {
    const before = problems.length;
    const t = Date.now();
    await page.goto(BASE + p.replace(/^\//, ""));
    let state = "ok";
    try {
      await page.waitForFunction(() => document.querySelector("main")?.children.length && !document.body.innerText.includes("Opening Baseline"), null, { timeout: 20_000 });
      await page.waitForTimeout(400);
      const alert = await page.locator("main [role=alert]").first().textContent({ timeout: 500 }).catch(() => null);
      if (alert) state = `ALERT: ${alert.slice(0, 200)}`;
    } catch { state = "TIMEOUT"; }
    const h = await page.locator("main h1").first().textContent({ timeout: 500 }).catch(() => "—");
    console.log(`${p.padEnd(24)} ${String(Date.now() - t).padStart(5)} ms  ${state === "ok" ? `"${h}"` : state}${problems.length > before ? `  (${problems.length - before} console problems)` : ""}`);
    for (const x of problems.slice(before)) console.log("      ", x);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${p === "/" ? "today" : p.slice(1).replace(/\//g, "_")}.png`), fullPage: true });
  }
  await browser.close();
} finally {
  srv.kill();
  rmSync(tmp, { recursive: true, force: true });
}
