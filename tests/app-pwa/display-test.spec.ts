import { expect, test } from "@playwright/test";

/** Display test (rc.4): rendering switches for the blurred-header investigation. Chromium, FICTIONAL/no data. */
const BASE = "/Health-dashboard/";
test.beforeEach(async ({ request }) => { expect((await request.post("/__serve?dir=dist-app-a")).status()).toBe(204); });

test("display test switches apply, survive a reload and clear again", async ({ page }, info) => {
  await page.goto(BASE + "settings");
  await page.getByRole("link", { name: /Display test/ }).click({ timeout: 20_000 });
  await expect(page.locator("main h1").first()).toHaveText("Display test", { timeout: 20_000 });
  await expect(page.getByText(/^Safe area: top/)).toBeVisible();
  const html = page.locator("html");
  await page.getByRole("switch", { name: "Glass blur off" }).click();
  await page.getByRole("switch", { name: "Ruler at the top" }).click();
  await expect(html).toHaveClass(/dx-noglass/);
  await expect(page.locator(".ruler-overlay")).toBeVisible();
  await page.screenshot({ path: info.outputPath(`display-test-${info.project.name}.png`) });
  await page.reload();
  await expect(html).toHaveClass(/dx-noglass/, { timeout: 20_000 }); // applied at startup, before the page renders
  await expect(page.getByRole("switch", { name: "Glass blur off" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "All off" }).click();
  await expect(html).not.toHaveClass(/dx-/);
  await page.reload();
  await expect(page.locator("main h1").first()).toHaveText("Display test", { timeout: 20_000 });
  await expect(html).not.toHaveClass(/dx-/);
});
