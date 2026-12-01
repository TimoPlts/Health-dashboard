/**
 * Update-path check against REAL older builds (fictional data, Chromium): the page and service worker of an old
 * deployment (e.g. pwa-poc-1, as installed on the iPhone), optionally a never-activated middle version, then the
 * current build. Uses only the old page's own controls, then relaunches, and prints what the new code reports.
 *   npx tsx pwa/build.ts --out pwa/dist-a   (from a checkout of the OLD tag)
 *   npx tsx pwa/build.ts --out pwa/dist-b   (from the middle tag, optional)
 *   npx tsx pwa/build.ts --out pwa/dist-c   (current)
 *   npx tsx scripts/pwa/update-path-check.ts
 */
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const PORT = 3324, B = `http://127.0.0.1:${PORT}/Health-dashboard/`;
const srv = spawn(process.execPath, ["--import", "tsx", "pwa/serve.ts", "--port", String(PORT), "--dir", "pwa/dist-a"], { stdio: "ignore" });
const serve = (dir: string) => fetch(`http://127.0.0.1:${PORT}/__serve?dir=${dir}`, { method: "POST" });
await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  const ready = () => page.getByText("SQLite (OPFS, opfs-sahpool)").waitFor();
  const sw = () => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return `waiting=${!!r?.waiting} installing=${r?.installing?.state ?? "-"} banner=${JSON.stringify(document.querySelector(".banner:not(.hidden)")?.textContent ?? "")}`; });
  await page.goto(B); await ready();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null).catch(() => undefined);
  await page.reload(); await ready();
  const log = page.getByRole("region", { name: "Offline logging (G5)" });
  await log.getByLabel("Morning weight in kg").fill("70.2"); await log.getByRole("button", { name: "Save" }).click();
  await log.getByText("Weight created.").waitFor();
  await log.getByLabel("Search generic foods").fill("banaan");
  await log.getByRole("listitem").filter({ hasText: "Banaan" }).first().getByRole("button", { name: "Add" }).click();
  await log.getByText(/Added 100 g Banaan/).waitFor();
  await log.getByRole("button", { name: "Taken" }).click();
  await log.getByText("Test supplement (fictional): taken").waitFor();
  console.log("1. old app:", await page.locator(".sub").textContent());
  if (existsSync("pwa/dist-b")) {
    await serve("dist-b");
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
    await page.waitForTimeout(2000);
    console.log("2. middle version deployed, never activated:", await sw());
  }
  await serve("dist-c");
  await page.getByRole("button", { name: "Check for update" }).click();
  await page.waitForTimeout(3000);
  console.log("3. after the OLD page's Check for update:", await sw());
  await page.reload(); await ready(); // iOS: swipe the app away and open it again
  await page.waitForTimeout(3000);
  const c10 = page.getByRole("region", { name: "Update persistence" });
  console.log("4. relaunched:", await page.locator(".sub").textContent());
  for (const row of await c10.locator(".row").allTextContents()) console.log("    ", row);
  console.log("     chip:", await c10.locator(".chip").textContent());
  console.log("     data:", (await log.textContent())?.match(/Weigh-in days\d+|Banaan · 100 g|Test supplement \(fictional\): \w+/g)?.join(" | "));
  await c10.getByRole("button", { name: "Check for update" }).click();
  await c10.getByText(/You are running the deployed version|Not installed|installed\. Restart/).waitFor({ timeout: 20_000 });
  console.log("5. Check for update now says:", await c10.getByRole("status").textContent());
} finally {
  await browser.close(); srv.kill();
}
