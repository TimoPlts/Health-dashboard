import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { FIXTURE, FIXTURE_PASS } from "./global-setup";

/**
 * Adaptive Baseline (features@1) on FICTIONAL data, in Chromium (not proof of iPhone behaviour): onboarding for people
 * without a wearable, navigation and Today that follow the chosen parts, turned-off pages, existing installations
 * unchanged, and preferences that travel with backups.
 */
const BASE = "/Health-dashboard/";
const tabs = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("link").allInnerTexts();
async function axe(page: Page) {
  await page.waitForTimeout(400);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.target} ${v.nodes[0]?.any[0]?.message ?? ""}`)).toEqual([]);
}
const h1 = (page: Page) => page.locator("main h1").first();
async function restoreWindowsData(page: Page) {
  await page.goto(BASE + "settings");
  await page.getByLabel("Backup passphrase").fill(FIXTURE_PASS);
  await page.getByLabel("Backup or Windows data file").setInputFiles(FIXTURE);
  await page.getByRole("alertdialog", { name: "Replace your data?" }).getByRole("button", { name: "Replace my data" }).click({ timeout: 20_000 });
  await expect(page.getByText("Your data was restored.")).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(async ({ context, request }) => {
  expect((await request.post("/__serve?dir=dist-app-a")).status()).toBe(204);
  await context.addInitScript(() => { Object.defineProperty(navigator, "canShare", { value: undefined }); });
});

test("a new user without a wearable: onboarding, adapted navigation and Today, turned-off pages", async ({ page }, info) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto(BASE);
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 20_000 });
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0); // no tabs during onboarding
  await axe(page);
  await page.screenshot({ path: info.outputPath(`welcome-${info.project.name}.png`), fullPage: true });
  await page.getByRole("button", { name: /^Nutrition & weight/ }).click();

  // Today: what is logged by hand, no wearable rings, no Google prompts.
  await expect(h1(page)).toHaveText("Today", { timeout: 20_000 });
  expect(await tabs(page)).toEqual(["Today", "Nutrition", "Weight", "Progress"]);
  await expect(page.getByRole("group", { name: "Quick actions" }).getByRole("button", { name: "Log weight" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Nutrition" })).toBeVisible();
  await expect(page.getByText("Connect your wearable")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Sync now/ })).toHaveCount(0);
  await expect(page.getByText("Recovery", { exact: true })).toHaveCount(0);
  await axe(page);
  await page.screenshot({ path: info.outputPath(`today-nowearable-${info.project.name}.png`), fullPage: true });

  // Weight logging works without Google.
  // rc.5: weight is a quick action at the top of Today; the weigh-in opens in a sheet (the same control as before).
  await page.getByRole("group", { name: "Quick actions" }).getByRole("button", { name: /^(Log weight|Weight [\d.]+ kg, edit)$/ }).click();
  const log = page.getByRole("dialog", { name: "Morning weight" });
  await log.getByLabel("Weight in kilograms").fill("74.0");
  await log.getByRole("button", { name: /^(Save|Update)$/ }).click();
  await expect(log.getByText(/Logged (at|today)/).first()).toBeVisible();

  // A bookmarked wearable page explains, and turns the part back on in one tap.
  await page.goto(BASE + "health");
  await expect(page.getByText("This part of Baseline is turned off.")).toBeVisible({ timeout: 20_000 });
  await axe(page);
  await page.getByRole("button", { name: "Turn on Health from a wearable" }).click();
  await expect(h1(page)).toHaveText("Health", { timeout: 20_000 });
  expect(await tabs(page)).toEqual(["Today", "Health", "Nutrition", "Progress"]);

  // Personalize: a single part off again; the switch reflects it, the data stays.
  await page.goto(BASE + "settings");
  const sw = page.getByRole("switch", { name: "Health from a wearable" });
  await expect(sw).toHaveAttribute("aria-checked", "true", { timeout: 20_000 });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => tabs(page)).toEqual(["Today", "Nutrition", "Weight", "Progress"]);
  await axe(page);
  await page.goto(BASE);
  await expect(page.getByRole("group", { name: "Quick actions" }).getByRole("button", { name: /^Weight [\d.]+ kg, edit$/ })).toBeVisible({ timeout: 20_000 });
  expect(problems).toEqual([]);
});

test("an existing installation is unchanged; switching modes adapts and switching back restores everything", async ({ page }, info) => {
  await restoreWindowsData(page);
  await page.goto(BASE);
  await expect(h1(page)).toHaveText("Today", { timeout: 20_000 }); // no onboarding for existing data
  expect(await tabs(page)).toEqual(["Today", "Health", "Training", "Nutrition", "Progress"]);
  await expect(page.getByText("Recovery").first()).toBeVisible();

  await page.goto(BASE + "settings");
  await page.getByRole("radio", { name: /^Fitness & lifestyle/ }).click();
  await expect.poll(() => tabs(page)).toEqual(["Today", "Training", "Nutrition", "Progress"]);
  await page.goto(BASE);
  await expect(h1(page)).toHaveText("Today", { timeout: 20_000 });
  await expect(page.getByText("Recovery", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Quick actions" }).getByRole("button", { name: /^(Log weight|Weight [\d.]+ kg, edit)$/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath(`today-lifestyle-${info.project.name}.png`), fullPage: true });

  await page.goto(BASE + "settings");
  await page.getByRole("radio", { name: /^Health & fitness/ }).click();
  await expect.poll(() => tabs(page)).toEqual(["Today", "Health", "Training", "Nutrition", "Progress"]);
  await page.goto(BASE);
  await expect(page.getByText("Recovery").first()).toBeVisible({ timeout: 20_000 }); // the synced data was never gone
});

test("preferences travel with backups", async ({ page }) => {
  await page.goto(BASE);
  await page.getByRole("button", { name: /^Fitness & lifestyle/ }).click({ timeout: 20_000 });
  await expect(h1(page)).toHaveText("Today", { timeout: 20_000 });
  await page.goto(BASE + "settings");
  await page.getByLabel("Backup passphrase").fill("fictional backup passphrase");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Back up to Files" }).click();
  const file = await (await dl).path();
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("All Baseline data on this iPhone was deleted.")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Backup passphrase").fill("fictional backup passphrase");
  await page.getByLabel("Backup or Windows data file").setInputFiles(file);
  await page.getByRole("alertdialog", { name: "Replace your data?" }).getByRole("button", { name: "Replace my data" }).click({ timeout: 20_000 });
  await expect(page.getByText("Your data was restored.")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => tabs(page)).toEqual(["Today", "Training", "Nutrition", "Progress"]);
  await expect(page.getByRole("radio", { name: /^Fitness & lifestyle/ })).toHaveAttribute("aria-checked", "true");
});
