import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * The PWA proof of concept end to end, in Chromium (fresh storage per test): database on OPFS, restart persistence,
 * offline launch and logging, encrypted backup and restore, an app update that migrates the database in place, and
 * the privacy rule that nothing leaves the device unless a button for it is tapped. Fictional values only.
 */
const BASE = "/Health-dashboard/";
const card = (page: Page, name: string) => page.getByRole("region", { name });

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.target} ${v.nodes[0]?.any[0]?.message ?? ""}`)).toEqual([]);
}

test("PWA proof of concept: database, offline, backup, update, privacy", async ({ page, context, request }, info) => {
  expect((await request.post("/__serve?dir=dist-a")).status()).toBe(204);
  // Record every request that leaves 127.0.0.1, and every console error or CSP violation.
  const external: string[] = [];
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { external.push(r.request().url()); return r.abort(); });
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(e.message));
  // A desktop browser would open its own share dialog: use the download path instead.
  await context.addInitScript(() => { Object.defineProperty(navigator, "canShare", { value: undefined }); });

  await page.goto(BASE);
  const db = card(page, "Database operations");
  await expect(db).toContainText("SQLite (OPFS, opfs-sahpool)");
  await expect(db).toContainText("Baseline tables · 9 migrations");
  await db.getByRole("button", { name: "Run database test" }).click();
  await expect(db.locator("li.ok")).toHaveCount(8);
  await expect(db.locator("li.bad")).toHaveCount(0);

  // Offline logging, online first.
  const log = card(page, "Offline logging (G5)");
  await log.getByLabel("Morning weight in kg").fill("72.4");
  await log.getByRole("button", { name: "Save" }).click();
  await expect(log.getByRole("status")).toHaveText("Weight created.");
  await log.getByLabel("Search generic foods").fill("rijst gekookt");
  await log.getByRole("listitem").filter({ hasText: "Witte rijst, gekookt" }).first().getByRole("button", { name: "Add" }).click();
  await expect(log).toContainText("Witte rijst, gekookt · 100 g");
  await log.getByRole("button", { name: "Apply demo routine" }).click();
  await expect(log.getByRole("status")).toContainText("Today already has 1 foods.");
  await log.getByRole("button", { name: "Add anyway" }).click();
  await expect(log.getByRole("status")).toHaveText("Added 3 planned foods.");
  await log.getByRole("button", { name: "Taken" }).click();
  await expect(log).toContainText("Test supplement (fictional): taken");

  // Restart: the database survives, and the service worker now controls the page.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect(db).toContainText("yes (launch 2)");
  await expect(db.locator(".chip")).toHaveText("Pass");
  await expect(log).toContainText("Weigh-in days1");
  await expect(log).toContainText("Witte rijst, gekookt · 100 g");
  await expect(card(page, "Offline launch")).toContainText("controls this page");

  // Offline launch and logging.
  await context.setOffline(true);
  await page.reload();
  await expect(card(page, "Offline launch").locator(".chip")).toHaveText("Pass");
  await log.getByLabel("Search generic foods").fill("banaan");
  await log.getByRole("listitem").filter({ hasText: "Banaan" }).first().getByRole("button", { name: "Add" }).click();
  await expect(log).toContainText(/Banaan[^·]*· 100 g/);
  const off = card(page, "Open Food Facts lookup");
  await off.getByLabel("Barcode").fill("5410000000001");
  await off.getByRole("button", { name: "Look up" }).click();
  await expect(off).toContainText(/Internet access is required|check the digits/);
  await off.getByLabel("Barcode").fill("3017624010701");
  await off.getByRole("button", { name: "Look up" }).click();
  await expect(off).toContainText("Internet access is required for products not looked up before.");
  await page.screenshot({ path: info.outputPath(`pwa-${info.project.name}-offline.png`), fullPage: true });
  await context.setOffline(false);

  // Backup: automatic test, then a real file through download and restore (wrong passphrase first).
  const bk = card(page, "Backup and restore");
  await bk.getByRole("button", { name: "Run automatic test" }).click();
  await expect(bk.locator(".chip")).toHaveText("Pass", { timeout: 30_000 });
  await expect(bk.locator("li.ok")).toHaveCount(5);
  await bk.getByLabel("Backup passphrase").fill("fictional passphrase 1");
  const dl = page.waitForEvent("download");
  await bk.getByRole("button", { name: "Create encrypted backup" }).click();
  const file = await (await dl).path();
  await log.getByRole("listitem").filter({ hasText: "Banaan" }).first().getByRole("button", { name: /Delete/ }).click();
  await expect(log.getByRole("listitem").filter({ hasText: "Banaan" })).toHaveCount(0);
  await bk.getByLabel("Backup passphrase").fill("not the right passphrase");
  await bk.getByLabel("Backup file").setInputFiles(file);
  await expect(page.getByText("Wrong passphrase, or the file was changed or damaged.")).toBeVisible({ timeout: 20_000 });
  await bk.getByLabel("Backup passphrase").fill("fictional passphrase 1");
  await bk.getByLabel("Backup file").setInputFiles(file);
  await expect(page.getByText(/^Restored\. 1 of 7 tables differ/)).toBeVisible({ timeout: 20_000 }); // the deleted banana is back
  await expect(log.getByRole("listitem").filter({ hasText: "Banaan" })).toHaveCount(1);

  // App update: build B adds a migration. "Check for update" waits for the download (it must not say "no newer
  // version" while installing), the new worker takes over by itself, the page offers Restart (database closed first),
  // and the restarted app keeps every row. The diagnostics show page, worker and deployed versions.
  const upd = card(page, "Update persistence");
  const oldVersion = (await page.locator(".sub").textContent())!.split("· ")[1]!;
  await expect(upd).toContainText(`Active service worker${oldVersion}`);
  expect((await request.post("/__serve?dir=dist-b")).status()).toBe(204);
  const before = await upd.textContent();
  await upd.getByRole("button", { name: "Check for update" }).click();
  await expect(upd.getByRole("status")).toHaveText(/^Version 0\.1-[0-9a-f]{10} is installed\. Restart Baseline to use it\.$/, { timeout: 30_000 });
  await expect(upd).not.toContainText("No newer version");
  await page.getByRole("button", { name: "Restart" }).click();
  await expect(upd.locator(".chip")).toHaveText("Data kept", { timeout: 20_000 });
  const newVersion = (await page.locator(".sub").textContent())!.split("· ")[1]!;
  expect(newVersion).not.toBe(oldVersion);
  await expect(upd).toContainText(`Active service worker${newVersion}`);
  await expect(upd).toContainText(`Deployed on GitHub Pages${newVersion}`);
  await expect(upd).toContainText(`Last install report${newVersion}: 11 files cached`);
  expect(await upd.textContent()).not.toEqual(before);
  await expect(upd).toContainText("p001_pwa_meta, p002_update_check, p003_update_test");
  await expect(upd).toContainText("1 weigh-ins · 5 diary · 1 supplement");
  await expect(log).toContainText("Weigh-in days1");
  await expect(log.getByRole("listitem").filter({ hasText: "Banaan" })).toHaveCount(1);
  await expect(log).toContainText("Test supplement (fictional): taken");

  // Google: nothing is loaded or sent before a tap, and without a client ID nothing happens at all.
  const g = card(page, "Google Health authentication");
  await g.getByRole("button", { name: "Connect" }).click();
  await expect(g.getByRole("status")).toHaveText("Enter the OAuth client ID first.");
  await expect(card(page, "Google Health API access").getByRole("button", { name: "Test the API" })).toBeDisabled();

  await page.screenshot({ path: info.outputPath(`pwa-${info.project.name}.png`), fullPage: true });
  await axe(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(external).toEqual([]);
  expect(problems.filter((p) => !/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(p))).toEqual([]);
});
