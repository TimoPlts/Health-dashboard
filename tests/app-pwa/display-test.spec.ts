import { expect, test } from "@playwright/test";

/** Display test (rc.4, rc.6): rendering switches for the blurred-header investigation. Chromium, FICTIONAL/no data. */
const BASE = "/Health-dashboard/";
test.beforeEach(async ({ request }) => { expect((await request.post("/__serve?dir=dist-app-a")).status()).toBe(204); });

test("display test switches apply, survive a reload and clear again", async ({ page }, info) => {
  await page.goto(BASE + "settings");
  await page.getByRole("link", { name: /Display test/ }).click({ timeout: 20_000 });
  await expect(page.locator("main h1").first()).toHaveText("Display test", { timeout: 20_000 });
  await expect(page.getByText(/^Safe area: top/)).toBeVisible();
  await expect(page.getByText(/^Status bar in use: /)).toBeVisible();
  await expect(page.getByText("Status bar style requested: black-translucent")).toBeVisible(); // rc.7: as verified on the iPhone
  await expect(page.getByText(/^First header line starts \d+ px/)).toBeVisible(); // page coordinates, never negative
  const html = page.locator("html");
  await page.getByRole("switch", { name: "Glass blur off" }).click();
  await page.getByRole("switch", { name: "Ruler at the top" }).click();
  await expect(html).toHaveClass(/dx-noglass/);
  await expect(page.locator(".ruler-overlay")).toBeVisible();
  const lineTop = async () => Number((await page.getByText(/^First header line starts/).innerText()).match(/(\d+) px/)![1]);
  const before = await lineTop();
  await page.getByRole("button", { name: "2 px more space" }).click();
  await page.getByRole("button", { name: "2 px more space" }).click();
  await expect(page.getByText("Extra space above the header: 4 px")).toBeVisible();
  expect(await lineTop()).toBe(before + 4);
  await page.screenshot({ path: info.outputPath(`display-test-${info.project.name}.png`) });
  await page.reload();
  await expect(html).toHaveClass(/dx-noglass/, { timeout: 20_000 }); // applied at startup, before the page renders
  await expect(page.getByRole("switch", { name: "Glass blur off" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Extra space above the header: 4 px")).toBeVisible();
  await page.getByRole("button", { name: "All off" }).click();
  await expect(html).not.toHaveClass(/dx-/);
  await expect(page.getByText("Extra space above the header: 0 px")).toBeVisible();
  await page.reload();
  await expect(page.locator("main h1").first()).toHaveText("Display test", { timeout: 20_000 });
  await expect(html).not.toHaveClass(/dx-/);
});

test("ring test (rc.10): each ring draws exactly its percentage, complete from 100 %", async ({ page }, info) => {
  await page.goto(BASE + "settings");
  await page.getByRole("link", { name: /Ring test/ }).click({ timeout: 20_000 });
  await expect(page.locator("main h1").first()).toHaveText("Ring test", { timeout: 20_000 });
  for (const [p, want] of [["0 %", null], ["25 %", "0.250"], ["50 %", "0.500"], ["75 %", "0.750"], ["99 %", "0.990"], ["100 %", "1.000"], ["125 %", "1.000"]] as const) {
    for (const name of ["Calories", "Protein", "Carbs", "Fat"]) {
      const ring = page.getByRole("img", { name: `${name} ring at ${p}` });
      if (want === null) await expect(ring.locator("[data-fraction]")).toHaveCount(0);
      else await expect(ring.locator("[data-fraction]")).toHaveAttribute("data-fraction", want);
    }
  }
  await expect(page.getByText(/ring receives/).first()).toBeVisible();
  await page.screenshot({ path: info.outputPath(`ring-test-${info.project.name}.png`), fullPage: true });
});
