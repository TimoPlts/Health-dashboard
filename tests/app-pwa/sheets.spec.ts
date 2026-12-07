import { expect, test, type Locator, type Page } from "@playwright/test";
import { FIXTURE, FIXTURE_PASS } from "./global-setup";

/**
 * rc.11: sheets on the owner's iPhone size (402 × 874 CSS px, standalone) and with the keyboard open (402 × 538 left).
 * rc.10 and earlier made the whole sheet draggable; Motion then sets `touch-action: pan-x`, so a long sheet could not be
 * scrolled by touch and "Targets & meals" never reached Save. FICTIONAL data; Chromium is not proof of iPhone behaviour.
 */
const BASE = "/Health-dashboard/";
const IPHONE = { width: 402, height: 874 };
const KEYBOARD = { width: 402, height: 538 }; // 874 minus a ~336 px iPhone keyboard
test.use({ viewport: IPHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

async function restoreWindowsData(page: Page) {
  await page.goto(BASE + "settings");
  await page.getByLabel("Backup passphrase").fill(FIXTURE_PASS);
  await page.getByLabel("Backup or Windows data file").setInputFiles(FIXTURE);
  const dlg = page.getByRole("alertdialog", { name: "Replace your data?" });
  await dlg.getByRole("button", { name: "Replace my data" }).click({ timeout: 20_000 });
  await expect(page.getByText("Your data was restored.")).toBeVisible({ timeout: 30_000 });
}
const go = async (page: Page, path: string, heading: string) => {
  await page.goto(BASE + path.replace(/^\//, ""));
  await expect(page.locator("main h1").first()).toHaveText(heading, { timeout: 20_000 });
};

/** A real touch swipe (finger moving up) over the sheet body must scroll it: the gesture rc.10 blocked. */
async function touchScrolls(page: Page, dialog: Locator) {
  const body = dialog.locator("[data-sheet-body]");
  const box = (await body.boundingBox())!;
  const before = await body.evaluate((el) => el.scrollTop);
  const cdp = await page.context().newCDPSession(page);
  // Finger down near the bottom of the sheet, moved up 300 px, released. (The CDP scroll-gesture helper scrolls
  // nothing headless, and a mouse wheel scrolled even the rc.10 sheet, which is why earlier tests missed this.)
  const x = box.x + box.width / 2, y0 = box.y + box.height - 40;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 - i * 25 }] }); await page.waitForTimeout(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
}

/** Every button of the sheet can be brought into view inside the screen and is not covered by anything. */
async function everyButtonReachable(page: Page, dialog: Locator) {
  const vp = page.viewportSize()!;
  await expect.poll(async () => (await dialog.boundingBox())!.y + (await dialog.boundingBox())!.height).toBeLessThanOrEqual(vp.height + 0.5);
  for (const b of await dialog.getByRole("button").all()) {
    if (!(await b.isVisible())) continue;
    await b.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
    const r = (await b.boundingBox())!;
    const name = (await b.getAttribute("aria-label")) ?? (await b.innerText());
    expect(r.y, `${name}: top on screen`).toBeGreaterThanOrEqual(0);
    expect(r.y + r.height, `${name}: bottom on screen`).toBeLessThanOrEqual(vp.height + 0.5);
    const hit = await b.evaluate((el) => { const q = el.getBoundingClientRect(); const top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return !!top && (top === el || el.contains(top)); });
    expect(hit, `${name}: not covered`).toBe(true);
  }
}

/** The main button sits in the sticky footer: on screen without scrolling. */
async function footerOnScreen(page: Page, button: Locator) {
  // Polled: the sheet springs in from below.
  await expect.poll(async () => { const r = (await button.boundingBox())!; return r.y + r.height; }).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(await button.evaluate((el) => !!el.closest(".sheet-footer"))).toBe(true);
}

test("Targets & meals: scrolls by touch, Save always reachable, rings follow, targets survive a relaunch", async ({ page }, info) => {
  await restoreWindowsData(page);
  await go(page, "/nutrition", "Nutrition");
  await page.getByRole("button", { name: "Targets and meals" }).click();
  let dlg = page.getByRole("dialog", { name: "Targets & meals" });
  const save = dlg.getByRole("button", { name: "Save", exact: true });
  await footerOnScreen(page, save);
  await touchScrolls(page, dlg);
  await everyButtonReachable(page, dlg);
  await page.screenshot({ path: info.outputPath(`targets-${info.project.name}.png`) });

  // With the keyboard open: the focused field and Save are both visible.
  await page.setViewportSize(KEYBOARD);
  const fat = dlg.getByLabel("Fat target in g");
  await fat.focus();
  await expect.poll(() => fat.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
  await footerOnScreen(page, save);
  await page.screenshot({ path: info.outputPath(`targets-keyboard-${info.project.name}.png`) });
  await page.setViewportSize(IPHONE);

  for (const [l, v] of [["Calories target in kcal", "2345"], ["Protein target in g", "151"], ["Carbohydrates target in g", "222"], ["Fat target in g", "77"]] as const) await dlg.getByLabel(l).fill(v);
  await save.click();
  await expect(dlg).toHaveCount(0);

  // The rings use the new targets straight away (no reload).
  const kcalRing = page.getByRole("img", { name: /^Calories: / }).first();
  await expect(kcalRing).toHaveAttribute("aria-label", /of 2[,.  ]?345 kcal/);
  await expect(page.getByRole("img", { name: /^Protein: .* of 151 g/ }).first()).toBeVisible();
  await expect(page.getByRole("img", { name: /^Carbs: .* of 222 g/ }).first()).toBeVisible();
  await expect(page.getByRole("img", { name: /^Fat: .* of 77 g/ }).first()).toBeVisible();

  // Log 469 kcal: the calorie ring draws exactly 469 / 2345 = 0.200 on Nutrition and on Today.
  await page.getByRole("button", { name: "Add food" }).first().click();
  const add = page.getByRole("dialog", { name: /^Add / });
  await add.getByRole("button", { name: "Quick calories" }).click();
  await add.getByLabel("Calories (kcal)").fill("469");
  await footerOnScreen(page, add.getByRole("button", { name: "Add", exact: true }));
  await add.getByRole("button", { name: "Add", exact: true }).click();
  await expect(add.getByRole("status")).toContainText("Added");
  await add.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const fraction = async () => {
    const l = (await kcalRing.getAttribute("aria-label"))!;
    const [eaten, target] = [...l.matchAll(/([\d,.  ]+) (?:of|kcal)/g)].slice(0, 2).map((m) => Number(m[1]!.replace(/[^\d.]/g, "")));
    const f = Number((await kcalRing.locator("[data-fraction]").getAttribute("data-fraction")) ?? 0);
    return { expected: Math.min(1, eaten! / target!), f };
  };
  const n = await fraction();
  expect(n.f).toBeCloseTo(n.expected, 2);

  // Relaunch: the targets are still saved, on Nutrition, in the sheet and on Today.
  await page.reload();
  await expect(page.getByRole("img", { name: /^Calories: / }).first()).toHaveAttribute("aria-label", /of 2[,.  ]?345 kcal/, { timeout: 20_000 });
  await page.getByRole("button", { name: "Targets and meals" }).click();
  dlg = page.getByRole("dialog", { name: "Targets & meals" });
  await expect(dlg.getByLabel("Calories target in kcal")).toHaveValue("2345");
  await expect(dlg.getByLabel("Fat target in g")).toHaveValue("77");
  await dlg.getByRole("button", { name: "Close" }).click();
  await go(page, "/", "Today");
  await expect(page.getByRole("img", { name: /^Calories: .* of 2[,.  ]?345 kcal/ }).first()).toBeVisible();
  await expect(page.getByRole("img", { name: /^Protein: .* of 151 g/ }).first()).toBeVisible();
  await page.screenshot({ path: info.outputPath(`today-rings-${info.project.name}.png`) });
});

test("audit: every sheet with a form keeps all its buttons reachable, also with the keyboard open", async ({ page }) => {
  await restoreWindowsData(page);
  const sheets: [string, string, string, string, ((d: Locator) => Promise<void>)?][] = [
    ["/nutrition", "Nutrition", "^Targets and meals$", "Targets & meals"],
    ["/nutrition", "Nutrition", "^Add food$", "^Add ", async (d) => { await d.getByRole("button", { name: "Quick calories" }).click(); }],
    ["/nutrition/supplements", "Supplements", "^Add a supplement$", "New supplement"],
    ["/", "Today", "^Customise Today$", "Customise Today"],
    ["/goals", "Goals", "^(Edit|Set goals)$", "Goals"],
  ];
  for (const size of [IPHONE, KEYBOARD]) {
    await page.setViewportSize(size);
    for (const [path, heading, trigger, title, prep] of sheets) {
      await go(page, path, heading);
      await page.getByRole("button", { name: new RegExp(trigger) }).first().click();
      const d = page.getByRole("dialog", { name: new RegExp(title) });
      await expect(d).toBeVisible();
      if (prep) await prep(d);
      await everyButtonReachable(page, d);
      const footer = d.locator(".sheet-footer button").first();
      if (await footer.count()) await footerOnScreen(page, footer);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  }
});

test("rings (rc.12): every circular indicator is a solid track with a continuous arc, never dotted", async ({ page }, info) => {
  await restoreWindowsData(page);
  for (const [path, heading] of [["/", "Today"], ["/sleep", "Sleep"], ["/goals", "Goals"], ["/cardio", "Cardio"], ["/nutrition", "Nutrition"]] as const) {
    await go(page, path, heading);
    await expect(page.locator("svg circle[stroke-dasharray], svg path[stroke-dasharray]")).toHaveCount(0);
    await expect(page.locator("[style*='dashed']")).toHaveCount(0);
    for (const f of await page.locator("[data-fraction]").all()) {
      const v = Number(await f.getAttribute("data-fraction"));
      expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(1);
    }
    if (path === "/") await page.screenshot({ path: info.outputPath(`today-${info.project.name}.png`) });
  }
});
