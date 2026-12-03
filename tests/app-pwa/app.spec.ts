import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { FIXTURE, FIXTURE_PASS } from "./global-setup";

/**
 * The complete Baseline PWA on FICTIONAL data, in Chromium (fresh storage per test; not proof of iPhone behaviour).
 * Each test brings the fictional Windows export in through Settings, exactly as the owner will.
 */
const BASE = "/Health-dashboard/";

async function axe(page: Page) {
  await page.waitForTimeout(400); // entrance animations ("rise") finish first, as in the Windows E2E tests
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.target} ${v.nodes[0]?.any[0]?.message ?? ""}`)).toEqual([]);
}
const go = async (page: Page, path: string, heading: string | RegExp) => {
  await page.goto(BASE + path.replace(/^\//, ""));
  await expect(page.locator("main h1").first()).toHaveText(heading, { timeout: 20_000 });
};

/** Restores the fictional Windows export through Settings (the owner's migration path). */
async function restoreWindowsData(page: Page) {
  await page.goto(BASE);
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 20_000 }); // an empty app starts with onboarding (rc.3)
  await page.goto(BASE + "settings"); // the owner restores Windows data instead of choosing a mode
  await page.getByLabel("Backup passphrase").fill(FIXTURE_PASS);
  await page.getByLabel("Backup or Windows data file").setInputFiles(FIXTURE);
  const dlg = page.getByRole("alertdialog", { name: "Replace your data?" });
  await expect(dlg).toContainText("windows data", { timeout: 20_000 });
  await dlg.getByRole("button", { name: "Replace my data" }).click();
  await expect(page.getByText("Your data was restored.")).toBeVisible({ timeout: 30_000 });
}

test("Windows data through Settings, every main page, daily logging, accessibility", async ({ page }, info) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) problems.push(m.text()); });
  await restoreWindowsData(page);

  for (const [p, h] of [["/", "Today"], ["/health", "Health"], ["/sleep", "Sleep"], ["/training", "Training"], ["/nutrition", "Nutrition"], ["/progress", "Progress"], ["/weight", "Weight"], ["/settings", "Settings"]] as const) {
    await go(page, p, h);
    await axe(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${p} overflows horizontally`).toBeLessThanOrEqual(0);
  }

  // Morning weight on Today (the shared component; the same steps as the Windows E2E test).
  await go(page, "/", "Today");
  // rc.5: weight is a quick action at the top of Today; the weigh-in opens in a sheet (the same control as before).
  await page.getByRole("group", { name: "Quick actions" }).getByRole("button", { name: /^(Log weight|Weight [\d.]+ kg, edit)$/ }).click();
  const log = page.getByRole("dialog", { name: "Morning weight" });
  const edit = log.getByRole("button", { name: "Edit" });
  await expect(log.getByLabel("Weight in kilograms").or(edit)).toBeVisible();
  if (await edit.isVisible()) await edit.click();
  const before = Number(await log.getByLabel("Weight in kilograms").inputValue());
  await log.getByRole("button", { name: "Increase by 0.1 kg" }).click();
  await expect(log.getByLabel("Weight in kilograms")).toHaveValue((before + 0.1).toFixed(1));
  await log.getByRole("button", { name: /^(Save|Update)$/ }).click();
  await expect(log.getByText(/Logged (at|today)/).first()).toBeVisible();

  // Water and supplements on Nutrition (written by the shared API routes, inside the worker).
  await go(page, "/nutrition", "Nutrition");
  await page.getByRole("button", { name: "Add 250 ml of water" }).first().click();
  await expect(page.getByRole("button", { name: /Remove 250 ml/ }).first()).toBeVisible();
  await go(page, "/nutrition/supplements", "Supplements");
  await page.getByRole("button", { name: "Mark Supplement B (demo) as taken" }).click();
  await expect(page.getByRole("button", { name: "Undo Supplement B (demo) taken" })).toHaveAttribute("aria-pressed", "true");

  // Everything survives a relaunch.
  await page.reload();
  await expect(page.getByRole("button", { name: "Undo Supplement B (demo) taken" })).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await go(page, "/", "Today");
  await expect(page.getByRole("group", { name: "Quick actions" }).getByRole("button", { name: /^Weight [\d.]+ kg, edit$/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath(`today-${info.project.name}.png`), fullPage: true });
  expect(problems).toEqual([]);
});
