import { expect, test, type Page } from "@playwright/test";
import { FIXTURE, FIXTURE_PASS } from "./global-setup";

/**
 * Offline use, app updates, encrypted backups and Google sync of the complete PWA, on FICTIONAL data in Chromium
 * (not proof of iPhone behaviour). Google is replaced inside these tests only: a fake sign-in library and mocked API
 * responses; nothing reaches Google.
 */
const BASE = "/Health-dashboard/";
const go = async (page: Page, path: string, heading: string | RegExp) => {
  await page.goto(BASE + path.replace(/^\//, ""));
  await expect(page.locator("main h1").first()).toHaveText(heading, { timeout: 20_000 });
};
async function restoreFile(page: Page, file: string, pass: string, kind: RegExp) {
  await page.getByLabel("Backup passphrase").fill(pass);
  await page.getByLabel("Backup or Windows data file").setInputFiles(file);
  const dlg = page.getByRole("alertdialog", { name: "Replace your data?" });
  await expect(dlg).toContainText(kind, { timeout: 20_000 });
  await dlg.getByRole("button", { name: "Replace my data" }).click();
  await expect(page.getByText("Your data was restored.")).toBeVisible({ timeout: 30_000 });
}
async function startWithWindowsData(page: Page) {
  await page.goto(BASE);
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 20_000 }); // an empty app starts with onboarding
  await page.goto(BASE + "settings");
  await restoreFile(page, FIXTURE, FIXTURE_PASS, /windows data/);
}
async function addWater(page: Page) {
  await go(page, "/nutrition", "Nutrition");
  const before = await page.getByRole("button", { name: /Remove 250 ml/ }).count();
  await page.getByRole("button", { name: "Add 250 ml of water" }).first().click();
  await expect(page.getByRole("button", { name: /Remove 250 ml/ })).toHaveCount(before + 1);
  return before + 1;
}
const waterCount = async (page: Page) => { await go(page, "/nutrition", "Nutrition"); return page.getByRole("button", { name: /Remove 250 ml/ }).count(); };

test.beforeEach(async ({ context, request }) => {
  expect((await request.post("/__serve?dir=dist-app-a")).status()).toBe(204);
  // A desktop browser would open its own share dialog: use the download path instead.
  await context.addInitScript(() => { Object.defineProperty(navigator, "canShare", { value: undefined }); });
});

test("offline relaunch works, and an update keeps every entry", async ({ page, context, request }) => {
  await startWithWindowsData(page);
  const water = await addWater(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("main h1").first()).toHaveText("Nutrition", { timeout: 20_000 });
  expect(await waterCount(page)).toBe(water);
  await go(page, "/weight", "Weight"); // a page never visited while online
  await context.setOffline(false);

  const before = await page.evaluate(() => document.documentElement.dataset.version);
  // Open Settings first, then publish B: a release that appears while the app is open. (Publishing before a full page
  // load lets that load itself pick up B, which is also correct but leaves nothing to restart.)
  await go(page, "/settings", "Settings");
  expect((await request.post("/__serve?dir=dist-app-b")).status()).toBe(204);
  // A tap during a re-render can go unanswered (seen once in ~10 runs); like a person, tap again if nothing responds.
  await expect(async () => {
    if (await page.getByRole("button", { name: "Check for update" }).isVisible()) await page.getByRole("button", { name: "Check for update" }).click();
    await expect(page.getByRole("status").filter({ hasText: /Checking|Downloading|is installed/ }).first()).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole("status").filter({ hasText: /is installed\. Restart to use it\./ }).first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Restart" }).first().click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.version).catch(() => before), { timeout: 30_000 }).not.toBe(before); // the page reloads meanwhile
  expect(await waterCount(page)).toBe(water); // real feature data, not just metadata
});

test("encrypted backup to a file; delete all; wrong passphrase refused; restore with confirmation", async ({ page }) => {
  await startWithWindowsData(page);
  const water = await addWater(page);
  await go(page, "/settings", "Settings");
  await page.getByLabel("Backup passphrase").fill("fictional backup passphrase");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Back up to Files" }).click();
  const file = await (await dl).path();
  await expect(page.getByText(/Backup created/)).toBeVisible();

  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("All Baseline data on this iPhone was deleted.")).toBeVisible({ timeout: 20_000 });
  await page.goto(BASE);
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 20_000 }); // empty again: onboarding
  await page.goto(BASE + "settings");

  await page.getByLabel("Backup passphrase").fill("not the right passphrase");
  await page.getByLabel("Backup or Windows data file").setInputFiles(file);
  await expect(page.getByText("Wrong passphrase, or the file was changed or damaged.")).toBeVisible({ timeout: 20_000 });
  await restoreFile(page, file, "fictional backup passphrase", /backup from/);
  expect(await waterCount(page)).toBe(water);
});

const FAKE_TOKEN = "fake-access-token-for-tests-only-91c2";
const FAKE_GSI = `window.google = { accounts: { oauth2: {
  initTokenClient: (c) => (window.__clientIdUsed = c.client_id, { requestAccessToken: () => setTimeout(() => c.callback({ access_token: ${JSON.stringify(FAKE_TOKEN)}, expires_in: 3600, scope: c.scope }), 20) }),
  hasGrantedAllScopes: () => true, revoke: (t, done) => done({ successful: true }),
} } };`;

test("Google: connect, sync through the shared engine; the token is never stored", async ({ page, context }) => {
  const auth = new Set<string>();
  let identity = "fictional-person-a";
  let calls = 0;
  await context.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_GSI }));
  await context.route("https://health.googleapis.com/**", (r) => {
    const cors = { "access-control-allow-origin": "http://127.0.0.1:3340", "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,POST" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    calls++;
    auth.add(r.request().headers().authorization ?? "");
    const body = r.request().url().endsWith("/profile") ? { age: 32 } : r.request().url().endsWith("/identity") ? { healthUserId: identity } : { dataPoints: [], rollupDataPoints: [] };
    return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
  });
  await startWithWindowsData(page);
  // A short first import keeps the test quick (the default is 365 days: minutes at Google's request rate).
  await page.evaluate(() => (window as unknown as { __baselineEngine: (c: string, a: unknown) => Promise<unknown> }).__baselineEngine("setMeta", { key: "backfillDays", value: "7" }));
  await page.getByLabel("OAuth client ID").fill("123456789-abcdefghijklmnop.apps.googleusercontent.com");
  await page.getByLabel("OAuth client ID").locator("..").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Client ID saved on this iPhone.")).toBeVisible();
  await page.getByRole("button", { name: "Connect Google", exact: true }).click();
  await expect(page.getByText("Connected. Tap Sync to import your data.")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /Sync now/ }).first().click();
  await expect.poll(() => calls, { timeout: 120_000 }).toBeGreaterThan(5);
  await expect.poll(() => page.evaluate(async () => {
    const r = await fetch("/api/sync"); return ((await r.json()) as { running: boolean }).running;
  }), { timeout: 150_000 }).toBe(false);
  expect([...auth]).toEqual([`Bearer ${FAKE_TOKEN}`]);
  await go(page, "/settings", "Settings");
  await expect(page.getByText("Last successful sync").locator("..")).toContainText(/just now|min ago/);

  // The token is nowhere but in the worker's memory and the Authorization header.
  const leaks = await page.evaluate(async (t) => {
    const found: string[] = [];
    if (document.documentElement.outerHTML.includes(t)) found.push("page");
    if (JSON.stringify({ ...localStorage, ...sessionStorage }).includes(t)) found.push("storage");
    for (const k of await caches.keys()) for (const req of await (await caches.open(k)).keys()) if ((req.url + (await (await caches.match(req))?.text().catch(() => "") ?? "")).includes(t)) found.push(`cache ${k}`);
    const db = await (window as unknown as { __baselineEngine: (c: string) => Promise<Uint8Array> }).__baselineEngine("exportDb");
    if (new TextDecoder("latin1").decode(db).includes(t)) found.push("database");
    return found;
  }, FAKE_TOKEN);
  expect(leaks).toEqual([]);

  // A different Google account is refused: two people's records never mix in one database.
  identity = "fictional-person-b";
  await page.getByRole("button", { name: "Renew access" }).click();
  await expect(page.getByText(/different Google account than the one this Baseline belongs to/)).toBeVisible({ timeout: 20_000 });
});

test("the installation's client ID: prefilled, Connect works without typing; a saved ID wins; clearing it falls back", async ({ page, context }) => {
  const DEFAULT = "111111111111-fictionaldefaultid.apps.googleusercontent.com"; // the test builds' fictional default
  const MANUAL = "222222222222-fictionalmanualid.apps.googleusercontent.com";
  await context.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_GSI }));
  await context.route("https://health.googleapis.com/**", (r) => {
    const cors = { "access-control-allow-origin": "http://127.0.0.1:3340", "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,POST" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(r.request().url().endsWith("/identity") ? { healthUserId: "fictional-person-a" } : {}) });
  });
  const used = () => page.evaluate(() => (window as unknown as { __clientIdUsed?: string }).__clientIdUsed);
  await page.goto(BASE + "settings");
  // A new installation: the field shows the installation's ID, and Connect works without typing anything.
  await expect(page.getByLabel("OAuth client ID")).toHaveValue(DEFAULT);
  await expect(page.getByText("Provided with this installation: just tap Connect Google.")).toBeVisible();
  await page.getByRole("button", { name: "Connect Google", exact: true }).click();
  await expect(page.getByText("Connected. Tap Sync to import your data.")).toBeVisible({ timeout: 20_000 });
  expect(await used()).toBe(DEFAULT);
  // A manually saved ID is kept (also after a relaunch) and used.
  await page.getByLabel("OAuth client ID").fill(MANUAL);
  await page.getByLabel("OAuth client ID").locator("..").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Client ID saved on this iPhone.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("OAuth client ID")).toHaveValue(MANUAL, { timeout: 20_000 });
  await expect(page.getByText("Provided with this installation: just tap Connect Google.")).toHaveCount(0);
  await page.getByRole("button", { name: "Renew access" }).click();
  await expect(page.getByText("Connected. Tap Sync to import your data.")).toBeVisible({ timeout: 20_000 });
  expect(await used()).toBe(MANUAL);
  // Clearing the field returns to the installation's ID.
  await page.getByLabel("OAuth client ID").fill("");
  await page.getByLabel("OAuth client ID").locator("..").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Using the client ID provided with this installation.")).toBeVisible();
  await expect(page.getByLabel("OAuth client ID")).toHaveValue(DEFAULT);
});
