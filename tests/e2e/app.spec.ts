import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { E2E_PASSWORD } from "../../playwright.config";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Password").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("/");
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-${name}.png`, fullPage: true });

async function axe(page: Page) {
  await expect(page).toHaveTitle(/\S/); // after a client navigation the new page title arrives a moment later
  // Measure the page at rest: entrance fades would otherwise be sampled half-transparent.
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => null))));
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes.length} nodes — ${v.nodes[0]?.target} ${v.nodes[0]?.html.slice(0, 160)} ${v.nodes[0]?.any[0]?.message ?? ""}`)).toEqual([]);
}

test("unauthenticated requests are blocked", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  expect((await request.get("/api/sync")).status()).toBe(401);
  expect((await request.post("/api/sync")).status()).toBe(401);
});

test("wrong password is rejected", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Password").fill("nope");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect password")).toBeVisible();
  await expect(page.getByText("Baseline")).toBeVisible();
  await shot(page, "login");
});

const noOverflow = async (page: import("@playwright/test").Page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
};

test("today, sleep, health, metric detail and trends render with demo data", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("status").filter({ hasText: "DEMO MODE" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Recovery/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Today.s training/ })).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, "today"); await axe(page); await noOverflow(page);

  // v0.9.1: Sleep lives under Health.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Health" }).click();
  await page.getByRole("link", { name: /^Sleep/ }).first().click();
  await expect(page.getByRole("heading", { name: "Sleep" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Sleep score/ })).toBeVisible();
  await shot(page, "sleep"); await axe(page); await noOverflow(page);
  // Details are one tap away (progressive disclosure).
  await page.getByText("Sleep stages", { exact: true }).click();
  await expect(page.getByRole("img", { name: "Sleep stages over the night" })).toBeVisible();
  await page.getByText("Score breakdown", { exact: true }).click();
  await page.getByRole("button", { name: "Method", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "How the sleep score works" })).toBeVisible();
  await shot(page, "sheet");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Health" }).click();
  await expect(page.getByRole("heading", { name: "Health" })).toBeVisible();
  await shot(page, "health"); await axe(page); await noOverflow(page);

  await page.goto("/metric/resting_hr?range=90d");
  await expect(page.getByRole("heading", { name: "Resting heart rate" })).toBeVisible();
  await expect(page.getByText("Personal baseline")).toBeVisible();
  await shot(page, "metric"); await axe(page); await noOverflow(page);

  await page.goto("/trends");
  await expect(page.getByRole("heading", { name: "Trends" })).toBeVisible();
  await shot(page, "trends"); await axe(page); await noOverflow(page);
});

test("training, workout detail, exclusion and settings", async ({ page }) => {
  await login(page);
  await page.goto("/training");
  await expect(page.getByRole("heading", { name: "Training" })).toBeVisible();
  await shot(page, "training"); await axe(page); await noOverflow(page);

  await page.locator('a[href^="/training/demo-ex-fitbit"]').first().click();
  await expect(page.getByRole("img", { name: "Heart rate over time" })).toBeVisible();
  await expect(page.getByText("Hevy (via Apple Health)")).toBeVisible();
  await expect(page).toHaveTitle(/Workout · Baseline/);
  await shot(page, "workout"); await axe(page); await noOverflow(page);

  await page.getByRole("button", { name: "Exclude from analytics" }).click();
  await expect(page.getByText("Excluded from analytics")).toBeVisible();
  await page.getByRole("button", { name: "Include in analytics" }).click();
  await expect(page.getByRole("button", { name: "Exclude from analytics" })).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Google Health" })).toBeVisible();
  await expect(page.getByText("Next automatic sync")).toBeVisible();
  await shot(page, "settings"); await axe(page);
});

test("sleep detail, cardio and workout labels", async ({ page }) => {
  await login(page);
  await page.goto("/sleep");
  await expect(page.getByText("Tonight", { exact: true })).toBeVisible();
  await page.getByText("Overnight heart rate, HRV and oxygen").click(); // details are one tap away
  await expect(page.getByRole("img", { name: "Heart rate during the night" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Blood oxygen during the night" })).toBeVisible();
  await expect(page.getByText("Compared with other nights")).toBeVisible();
  await page.getByRole("button", { name: /Methods/ }).click();
  await expect(page.getByRole("dialog", { name: "How sleep is calculated" })).toBeVisible();
  await page.keyboard.press("Escape");
  await axe(page); await noOverflow(page);

  await page.goto("/cardio");
  await expect(page.getByRole("heading", { name: "Cardio" })).toBeVisible();
  await expect(page.getByText("Heart-rate zones this week")).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "cardio"); await axe(page); await noOverflow(page);
  await page.getByRole("button", { name: "Heart-rate zones explained" }).click();
  await expect(page.getByRole("dialog", { name: "Heart-rate zones explained" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/training?range=90d&cat=push");
  await expect(page.getByRole("link", { name: /Push day/ }).first()).toBeVisible();
  await page.getByRole("link", { name: /Push day/ }).first().click();
  await expect(page.getByRole("heading", { name: "Push day" })).toBeVisible();
  await page.getByRole("button", { name: /Edit label/ }).click();
  const dlg = page.getByRole("dialog", { name: "Label workout" });
  await expect(dlg).toBeVisible();
  await shot(page, "workout-label");
  await dlg.getByRole("button", { name: "Effort 8" }).click();
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Effort 8/10")).toBeVisible();
  await axe(page); await noOverflow(page);
});

test("goals, journal and customisable Today", async ({ page }) => {
  await login(page);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/goals");
  await expect(page.getByRole("heading", { name: "Goals" })).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "goals"); await axe(page); await noOverflow(page);
  await page.getByRole("button", { name: "Edit" }).first().click();
  const g = page.getByRole("dialog", { name: "Goals" });
  await g.getByLabel("Steps goal").fill("10000");
  await g.getByRole("button", { name: "Save goals" }).click();
  await expect(page.getByText("/ 10,000").first()).toBeVisible();

  await page.goto("/journal");
  await expect(page.getByRole("heading", { name: "Journal" })).toBeVisible();
  const supplements = page.getByRole("group", { name: "Supplements" });
  await supplements.getByRole("button", { name: "Yes" }).click();
  await expect(supplements.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Clear Supplements" }).click();
  await expect(supplements.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(300);
  await shot(page, "journal"); await axe(page); await noOverflow(page);
  await page.getByRole("button", { name: "Manage habits" }).click();
  const m = page.getByRole("dialog", { name: "Manage habits" });
  await m.getByLabel("New habit name").fill("Meditation");
  await m.getByRole("button", { name: "Add", exact: true }).click();
  await expect(m.getByLabel("Name of Meditation").first()).toBeVisible();
  await shot(page, "habits");
  await page.keyboard.press("Escape");

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Journal/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Customise Today" }).click();
  const c = page.getByRole("dialog", { name: "Customise Today" });
  await c.getByRole("switch", { name: /Show Today.s training/ }).click();
  await c.getByRole("button", { name: "Move Journal up" }).click();
  await shot(page, "customise");
  await c.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("No workouts recorded on this day.")).toHaveCount(0);
  await axe(page); await noOverflow(page);
  await page.getByRole("button", { name: "Customise Today" }).click();
  await page.getByRole("dialog", { name: "Customise Today" }).getByRole("button", { name: "Recommended layout" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Today.s training/ })).toBeVisible();

  // v0.9.2: a page opened from a Today card goes back to Today (as before v0.9.1); from Progress it goes back to Progress.
  await page.locator('main a[href^="/journal"]').last().click();
  await expect(page.getByRole("heading", { name: "Journal" })).toBeVisible();
  await page.getByRole("link", { name: "Next day" }).or(page.getByRole("link", { name: "Previous day" })).first().click();
  await expect(page).toHaveURL(/from=today/);
  await page.locator("main").getByRole("link", { name: "Today", exact: true }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/progress");
  await page.locator('main a[href="/journal"]').click();
  await expect(page.getByRole("heading", { name: "Journal" })).toBeVisible();
  await expect(page.locator('main a[href="/progress"]').first()).toBeVisible();
  await page.goto("/goals?from=today");
  await expect(page.locator('main a[href="/"]').first()).toContainText("Today");
  await page.goto("/goals?from=elsewhere");
  await expect(page.locator('main a[href="/progress"]').first()).toContainText("Progress");
});

test("weight, energy, reports and associations", async ({ page }) => {
  await login(page);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/body");
  await expect(page.getByRole("heading", { name: "Body & energy" })).toBeVisible();
  await expect(page.getByText("Weight trend")).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "body"); await axe(page); await noOverflow(page);

  await page.goto("/progress");
  await page.getByRole("link", { name: /^Reports/ }).click();
  await expect(page.getByText("Weekly report")).toBeVisible();
  await expect(page.getByRole("heading", { name: /–/ })).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "report-week"); await axe(page); await noOverflow(page);
  await page.goto("/reports?kind=month");
  await expect(page.getByText("Monthly report")).toBeVisible();
  await axe(page); await noOverflow(page);

  await page.goto("/journal");
  await expect(page.getByText("Associations", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "How associations work" }).click();
  await expect(page.getByRole("dialog", { name: "How associations work" })).toBeVisible();
  await page.keyboard.press("Escape");
  await shot(page, "journal-assoc");
});

test("v0.7: health monitor, calendar, timeline and training planner", async ({ page }) => {
  await login(page);

  await page.goto("/health");
  await page.getByRole("link", { name: /monitor/i }).first().click();
  await expect(page.getByRole("heading", { name: "Health monitor" })).toBeVisible();
  const hrv = page.getByRole("region", { name: "Heart rate variability" });
  await expect(hrv.getByText("Normal range")).toBeVisible();
  await expect(hrv.getByText(/of 28 days/)).toBeVisible();
  await expect(page.getByRole("img", { name: /Heart rate variability .*normal range/ })).toBeVisible();
  await page.getByRole("button", { name: "How ranges are calculated" }).click();
  await expect(page.getByRole("dialog", { name: "How ranges are calculated" })).toContainText("not a medical reference range");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await shot(page, "monitor"); await axe(page); await noOverflow(page);

  await page.goto("/calendar");
  await expect(page.getByRole("grid", { name: "Recovery calendar" })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Summary of / })).toBeVisible();
  // A day before the data starts is shown as "no data", not as zero.
  await page.goto(`/calendar?month=${new Date(Date.now() - 62 * 86_400_000).toISOString().slice(0, 7)}&show=steps`);
  await expect(page.getByRole("button", { name: /no steps data/ }).first()).toBeVisible();
  await page.goto("/calendar?show=sleep");
  await expect(page.getByRole("grid", { name: "Sleep score calendar" })).toBeVisible();
  const days = page.getByRole("grid").getByRole("button", { disabled: false });
  await days.first().click(); // the 1st of the month is always a past day (on the 1st it is the only one)
  await expect(page.getByRole("region", { name: /^Summary of / }).getByText("Time asleep")).toBeVisible();
  await page.waitForTimeout(300);
  await shot(page, "calendar"); await axe(page); await noOverflow(page);
  await page.getByRole("region", { name: /^Summary of / }).getByRole("link", { name: "Timeline" }).click();

  await expect(page.getByRole("heading", { name: "Timeline" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Heart rate over the day" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Sleep stages" })).toBeVisible();
  const tl = page.getByRole("group", { name: /^Day timeline/ });
  const box = (await tl.boundingBox())!;
  // Retry until the client component has hydrated (a drag before that is a no-op on a server-rendered page).
  await expect(async () => {
    await page.mouse.move(box.x + box.width * 0.4, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + 60, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByRole("region", { name: "Selected interval" }).getByRole("heading")).toHaveText(/\d\d:\d\d – \d\d:\d\d/, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole("button", { name: "Last night" }).click();
  await expect(page.getByRole("region", { name: "Selected interval" })).toContainText(/Deep \d+m/);
  await page.waitForTimeout(300);
  await shot(page, "timeline"); await axe(page); await noOverflow(page);

  await page.goto("/training");
  await page.getByRole("link", { name: /Training plan/ }).click();
  await expect(page.getByRole("heading", { name: "Planner" })).toBeVisible();
  await expect(page.getByText("Adherence", { exact: true })).toBeVisible();
  await expect(page.getByText("Adjusted").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Push workouts" })).toBeVisible();
  await page.waitForTimeout(300);
  await shot(page, "planner"); await axe(page); await noOverflow(page);
  // Adjust a day next week, then reset it.
  const sunday = page.getByRole("button", { name: /^Sun .*Adjust this day$/ }).last();
  await sunday.click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("radio", { name: "Train" }).click();
  await dlg.getByLabel("Name").fill("Long walk");
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: /^Sun .*Long walk.*Adjust this day$/ })).toBeVisible();
  await page.getByRole("button", { name: /^Sun .*Long walk.*Adjust this day$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Back to weekly plan" }).click();
  await expect(page.getByRole("button", { name: /Long walk/ })).toHaveCount(0);
});

test("training plan API refuses unauthenticated requests", async ({ request }) => {
  expect((await request.post("/api/training/plan", { data: { clear: true } })).status()).toBe(401);
});

test("v0.7.1: weight logging, dashboard, phases, history and calendar", async ({ page }) => {
  await login(page);
  // rc.5: weight is a quick action at the top of Today; the weigh-in opens in a sheet (the same control as before).
  await page.getByRole("group", { name: "Quick actions" }).getByRole("button", { name: /^(Log weight|Weight [\d.]+ kg, edit)$/ }).click();
  const log = page.getByRole("dialog", { name: "Morning weight" });
  // v0.9.1 Today card: one row when not logged yet; one line + Edit once logged (an earlier project may have logged today).
  const edit = log.getByRole("button", { name: "Edit" });
  await expect(log.getByLabel("Weight in kilograms").or(edit)).toBeVisible();
  if (await edit.isVisible()) await edit.click();
  await expect(log.getByLabel("Weight in kilograms")).not.toHaveValue("");
  await expect(async () => {
    const before = Number(await log.getByLabel("Weight in kilograms").inputValue());
    await log.getByRole("button", { name: "Increase by 0.1 kg" }).click();
    await expect(log.getByLabel("Weight in kilograms")).toHaveValue((before + 0.1).toFixed(1), { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await log.getByRole("button", { name: /^(Save|Update)$/ }).click();
  await expect(log.getByText(/Logged (at|today)/).first()).toBeVisible();
  await shot(page, "today-weight");

  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: "Progress" })).toBeVisible();
  await page.getByRole("link", { name: /Trend weight/ }).first().click();
  await expect(page.getByRole("heading", { name: "Weight", exact: true })).toBeVisible();
  await expect(page.getByText("7-day avg")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Measured weight \(dots\) and smoothed trend/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Current phase Lean-out" })).toBeVisible();
  await page.getByText(/^Past phases/).click(); // v0.9.1: history behind a disclosure
  await expect(page.getByText("Maintenance", { exact: false }).first()).toBeVisible();
  await page.getByRole("tab", { name: "1Y" }).click();
  await expect(page).toHaveURL(/range=1y/);
  const chart = page.getByRole("group", { name: /^Weight chart/ });
  await chart.focus();
  await page.keyboard.press("Home");
  await expect(page.getByRole("region", { name: "Selected weigh-in" })).toContainText(/kg/);
  await page.getByRole("button", { name: "How weight is calculated" }).click();
  await expect(page.getByRole("dialog", { name: "How weight is calculated" })).toContainText("never zero");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await shot(page, "weight"); await axe(page); await noOverflow(page);

  // Edit the current phase (target rate), then back.
  await page.getByRole("button", { name: "Edit phase" }).click();
  const ph = page.getByRole("dialog", { name: "Edit phase" });
  await ph.getByLabel("Target kg / week").fill("-0.3");
  await ph.getByRole("button", { name: "Save phase" }).click();
  await expect(page.getByText("−0.30 kg/wk").first()).toBeVisible(); // the observed rate can round to the same value

  // History: annotate the manual entry, make a Google reading the day's weight.
  await page.getByRole("link", { name: "History ›" }).click();
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await page.getByRole("button", { name: /, manual.*Options$/ }).first().click();
  const ed = page.getByRole("dialog");
  await ed.getByLabel("Note").fill("E2E note (fictional)");
  await ed.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("“E2E note (fictional)”").first()).toBeVisible();
  await page.getByRole("button", { name: /Smart scale \(demo\)\. Options$/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Use as this day's morning weigh-in" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(300);
  await shot(page, "weight-history"); await axe(page); await noOverflow(page);

  await page.goto("/calendar?show=weight");
  await expect(page.getByRole("grid", { name: "Weight calendar" })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Summary of / }).getByText("Weight", { exact: true })).toBeVisible();
  await axe(page); await noOverflow(page);
});

test("weight API refuses unauthenticated requests", async ({ request }) => {
  expect((await request.post("/api/weight", { data: { mode: "morning", date: "2026-01-01", kg: 80 } })).status()).toBe(401);
  expect((await request.post("/api/weight/phases", { data: { action: "delete", id: crypto.randomUUID() } })).status()).toBe(401);
  expect((await request.post("/api/weight/morning", { data: { tMs: 1, sourceId: 1 } })).status()).toBe(401);
});

// ---------------------------------------------------------------------------------------------------------------
// v0.8.0 nutrition (fictional demo provider; no network). Each project uses its own barcodes so runs stay independent.
const gtinFor = (body: string) => { let s = 0; for (let i = 0; i < body.length; i++) s += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1); return `${body}${(10 - (s % 10)) % 10}`; };
const DEMO_WATER = gtinFor("000000000108");

test("v0.8.0: food diary, barcode lookup, new food, quick add, edit, water, complete day", async ({ page }) => {
  const tag = test.info().project.name;
  const unknown = gtinFor(`00000000${930 + ["iphone-dark", "iphone-light", "desktop"].indexOf(tag)}0`);
  await login(page);
  await expect(page.getByRole("region", { name: "Nutrition" })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Nutrition" }).click();
  await expect(page.getByRole("heading", { name: "Nutrition" })).toBeVisible();
  // rc.8: calorie ring and three macro rings, each described for screen readers.
  const summary = page.getByRole("region", { name: "Day summary" });
  await expect(summary.getByRole("img", { name: /^Calories: / })).toBeVisible();
  for (const m of ["Protein", "Carbs", "Fat"]) await expect(summary.getByRole("img", { name: new RegExp(`^${m}: `) })).toBeVisible();
  // rc.10: the calorie ring draws exactly eaten ÷ target (from its own label), and follows log / edit / delete.
  const kcalRing = summary.getByRole("img", { name: /^Calories: / });
  const ringState = async () => {
    const label = (await kcalRing.getAttribute("aria-label"))!;
    const m = label.match(/^Calories: ≥?([\d,]+) of ([\d,]+) kcal eaten/);
    const drawn = await kcalRing.locator("[data-fraction]").getAttribute("data-fraction").catch(() => null);
    return { want: m ? Math.min(1, Number(m[1]!.replace(/,/g, "")) / Number(m[2]!.replace(/,/g, ""))) : 0, drawn: drawn === null ? 0 : Number(drawn) };
  };
  const ringMatches = async () => { const r = await ringState(); expect(Math.abs(r.drawn - r.want)).toBeLessThan(0.002); return r.drawn; };
  const f0 = await ringMatches();
  await page.waitForTimeout(400);
  await shot(page, "nutrition"); await axe(page); await noOverflow(page);

  // Unknown barcode → not in Open Food Facts → enter from the label once → log it.
  const lunch = page.getByRole("region", { name: "Lunch" });
  await expect(async () => {
    await lunch.getByRole("button", { name: "Add food" }).click();
    await expect(page.getByRole("dialog", { name: "Add to Lunch" })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  const add = page.getByRole("dialog", { name: "Add to Lunch" });
  await add.getByLabel("Search foods").fill(unknown);
  await add.getByLabel("Search foods").press("Enter");
  await expect(add.getByText(/is not in Open Food Facts/)).toBeVisible();
  await shot(page, "nutrition-not-found");
  await add.getByLabel("Food name").fill(`E2E protein bar ${tag} (fictional)`);
  await add.getByLabel(/^Energy per 100 g/).fill("380");
  await add.getByLabel(/^Protein per 100 g/).fill("30");
  await add.getByLabel(/^Carbohydrates per 100 g/).fill("35");
  await add.getByLabel(/^Fat per 100 g/).fill("12");
  await add.getByRole("button", { name: "Save food" }).click();
  await add.getByLabel(/^Amount in g/).fill("60");
  await expect(add.getByLabel("Nutrition for this amount")).toContainText("228");
  await add.getByRole("button", { name: "Add to diary" }).click();
  await expect(add.getByRole("status")).toContainText("Added");

  // Known Open Food Facts product (demo provider): product card with its source, then log 1 bottle.
  await add.getByLabel("Search foods").fill(DEMO_WATER);
  await add.getByLabel("Search foods").press("Enter");
  const choose = add.getByRole("button", { name: "Choose amount" });
  await expect(add.getByRole("button", { name: /^(Choose amount|Add to diary)$/ })).toBeVisible();
  if (await choose.isVisible()) {
    await expect(add.getByText("Open Food Facts", { exact: false }).first()).toBeVisible();
    await shot(page, "nutrition-product");
    await choose.click();
  }
  await add.getByRole("button", { name: "1 bottle (500 ml)" }).click();
  await add.getByRole("button", { name: "Add to diary" }).click();
  await expect(add.getByRole("status")).toContainText("Added");
  await add.getByRole("button", { name: "Done" }).click();
  await expect(lunch.getByText(`E2E protein bar ${tag} (fictional)`).first()).toBeVisible();

  // Edit the entry: 60 g → 90 g. The snapshot scales; the food itself is untouched.
  await lunch.getByRole("button", { name: new RegExp(`E2E protein bar ${tag}`) }).first().click();
  const ed = page.getByRole("dialog", { name: "Edit entry" });
  await ed.getByLabel("Amount").fill("90");
  await expect(ed.getByText(/^342 kcal/)).toBeVisible();
  await ed.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(ringMatches).toBeGreaterThan(f0); // logged and edited food fills the ring further
  const f1 = await ringMatches();

  // Quick calories in Snacks.
  const snacks = page.getByRole("region", { name: "Snacks" });
  await snacks.getByRole("button", { name: "Add food" }).click();
  const qa = page.getByRole("dialog", { name: "Add to Snacks" });
  await qa.getByRole("button", { name: "Quick calories" }).click();
  await qa.getByLabel("Calories (kcal)").fill("123");
  await qa.getByRole("button", { name: "Add", exact: true }).click();
  await expect(qa.getByRole("status")).toContainText("Added");
  await qa.getByRole("button", { name: "Done" }).click();
  await expect(snacks.getByText("Quick entry").first()).toBeVisible();
  await expect.poll(ringMatches).toBeGreaterThan(f1);
  // Delete the quick entry again: the ring goes back.
  await snacks.getByRole("button", { name: /Quick entry/ }).first().click();
  await page.getByRole("dialog", { name: "Edit entry" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(ringMatches).toBeCloseTo(f1, 2);

  // Water and the "day complete" toggle.
  await page.getByRole("button", { name: "Add 250 ml of water" }).first().click();
  await expect(page.getByRole("button", { name: /Remove 250 ml/ }).first()).toBeVisible();
  const done = page.getByRole("button", { name: /Mark day as complete|Day logged completely/ });
  const was = await done.getAttribute("aria-pressed");
  await done.click();
  await expect(done).toHaveAttribute("aria-pressed", was === "true" ? "false" : "true");
  await page.waitForTimeout(300);
  await shot(page, "nutrition-logged"); await axe(page); await noOverflow(page);

  // rc.8: food planned with an earlier version (the demo's "tomorrow planned") is kept, marked and not counted.
  // rc.5: the week strip replaced the day arrows; tomorrow is one tap ahead (or in next week's strip).
  const days = page.getByRole("navigation", { name: "Days of this week" }).getByRole("link");
  const cur = await days.evaluateAll((els) => els.findIndex((e) => e.getAttribute("aria-current") === "date"));
  if (cur >= 0 && cur < (await days.count()) - 1) await days.nth(cur + 1).click();
  else { await page.getByRole("link", { name: "Next week" }).click(); await page.getByRole("navigation", { name: "Days of this week" }).getByRole("link").first().click(); }
  await expect(page.getByText(/planned earlier, not counted/).first()).toBeVisible();
  await page.getByText(/Planned earlier, not counted · /).first().click();
  const edit = page.getByRole("dialog", { name: "Edit entry" });
  await expect(edit.getByRole("button", { name: "Count it" })).toBeVisible(); // counted only on request
  await expect(edit.getByLabel("Time")).toHaveCount(0); // rc.8: no time field
  await expect(edit.getByRole("group", { name: "Status" })).toHaveCount(0); // rc.8: no eaten/planned choice
  await page.keyboard.press("Escape");
});

test("v0.8.0: nutrition trends, food library, recipe, calendar and report", async ({ page }) => {
  await login(page);
  await page.goto("/nutrition/trends");
  await expect(page.getByRole("heading", { name: "Nutrition trends" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Calorie intake over 30 days/ })).toBeVisible();
  await expect(page.getByText("Est. energy balance").first()).toBeVisible();
  await page.getByRole("tab", { name: "90D" }).click();
  await expect(page).toHaveURL(/range=90d/);
  await page.waitForTimeout(300);
  await shot(page, "nutrition-trends"); await axe(page); await noOverflow(page);

  await page.goto("/nutrition/foods");
  await expect(page.getByRole("heading", { name: "Foods" })).toBeVisible();
  await page.getByLabel("Filter your foods").fill("granola");
  await page.getByRole("link", { name: /Crunchy granola/ }).click();
  await expect(page.getByRole("heading", { name: "Crunchy granola" })).toBeVisible({ timeout: 20_000 }); // first visit compiles the page in dev
  await expect(page.getByText("not given").first()).toBeVisible(); // missing fibre stays unknown
  await expect(page.getByText(/Open Database Licence/)).toBeVisible();
  await shot(page, "food-detail"); await axe(page); await noOverflow(page);

  await page.goto("/nutrition/recipes/new?kind=recipe");
  await page.getByLabel("Name", { exact: true }).fill(`E2E pancakes ${test.info().project.name} (fictional)`);
  await page.getByLabel("Add an ingredient from your foods").fill("rolled oats");
  await page.getByRole("button", { name: /Rolled oats/ }).first().click();
  await page.getByRole("button", { name: "g", exact: true }).first().click();
  await page.getByLabel("Amount of Rolled oats").fill("80");
  await page.getByLabel("Finished weight after cooking in grams").fill("200");
  await expect(page.getByLabel("Recipe nutrition")).toContainText("298");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/Recipe/); // client navigation: wait for the new page metadata before axe
  await shot(page, "recipe"); await axe(page); await noOverflow(page);

  await page.goto("/calendar?show=food");
  await expect(page.getByRole("grid", { name: "Calories eaten calendar" })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Summary of / }).getByRole("term").filter({ hasText: /^Food$/ })).toBeVisible();
  await axe(page);

  await page.goto("/reports?kind=week");
  await expect(page.getByRole("region", { name: "Nutrition" })).toBeVisible();
});

test("nutrition API refuses unauthenticated requests", async ({ request }) => {
  expect((await request.post("/api/food/lookup", { data: { code: DEMO_WATER } })).status()).toBe(401);
  expect((await request.post("/api/food/search", { data: { q: "skyr", remote: true } })).status()).toBe(401);
  expect((await request.post("/api/food/diary", { data: { action: "complete", date: "2026-01-01", complete: true } })).status()).toBe(401);
  expect((await request.post("/api/food/foods", { data: { action: "delete", id: crypto.randomUUID() } })).status()).toBe(401);
  expect((await request.get(`/api/food/image/${"0".repeat(32)}`)).status()).toBe(401);
});

test("v0.9.3: generic foods, unified search with undo, daily routines, supplements", async ({ page }) => {
  await login(page);
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  // The projects share one demo database: each applies its routine to its own future day.
  const own = 2 + ["iphone-dark", "iphone-light", "desktop"].indexOf(test.info().project.name);
  // `next dev` compiles a route on first use and may reload the page while doing so; compile the new routes first.
  for (const [url, data] of [["/api/food/search", { q: "rijst" }], ["/api/food/routines", {}], ["/api/supplements", {}]] as const) await page.request.post(url, { data });
  await page.goto("/nutrition");
  await expect(page.getByRole("list", { name: "Routines and supplements" })).toBeVisible();

  // Generic food from the offline library: Dutch query, kind label, CIQUAL source, log, then undo.
  const dinner = page.getByRole("region", { name: "Dinner" });
  await expect(async () => {
    await dinner.getByRole("button", { name: "Add food" }).click();
    await expect(page.getByRole("dialog", { name: "Add to Dinner" })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  const add = page.getByRole("dialog", { name: "Add to Dinner" });
  await add.getByLabel("Search foods").fill("rijst gekookt");
  const rice = add.getByRole("button", { name: /Witte rijst, gekookt/ }).first();
  await expect(rice).toBeVisible();
  await expect(rice).toContainText("Generic");
  await rice.click();
  await add.getByText("Per 100 g, source and more nutrients").click();
  await expect(add).toContainText("ANSES-CIQUAL");
  await add.getByLabel("Amount in g").fill("180");
  await add.getByRole("button", { name: "Add to diary" }).click();
  await expect(add.getByRole("status")).toContainText("Added Witte rijst, gekookt");
  await add.getByRole("button", { name: "Undo" }).click();
  await expect(add.getByRole("status")).toContainText("Removed again");
  // typo and English
  await add.getByLabel("Search foods").fill("brocolli");
  await expect(add.getByRole("button", { name: /Broccoli/ }).first()).toBeVisible();
  await add.getByLabel("Search foods").fill("chicken breast");
  await expect(add.getByRole("button", { name: /Kipfilet/ }).first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Apply the routine of a future day: it counts there (rc.8); a second routine asks before changing the day; undo.
  await page.goto(`/nutrition?date=${day(own)}`);
  await page.getByRole("button", { name: "Apply a routine" }).click();
  const apply = page.getByRole("dialog", { name: /Apply a routine/ });
  await expect(apply.getByRole("group", { name: "Log as" })).toHaveCount(0); // rc.8: no eaten/planned choice
  await apply.getByRole("button", { name: /^Apply / }).click();
  await expect(apply.getByRole("status")).toContainText("added");
  await shot(page, "routine-applied");
  await apply.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("region", { name: "Lunch" })).not.toContainText("Nothing logged");
  await page.getByRole("button", { name: "Apply a routine" }).click();
  const again = page.getByRole("dialog", { name: /Apply a routine/ });
  await again.getByRole("radio", { checked: false }).first().click(); // the other routine
  await again.getByRole("button", { name: /^Apply / }).click();
  await expect(again.getByRole("alert")).toContainText("already has food");
  await again.getByRole("button", { name: "Add to what is there" }).click();
  await expect(again.getByRole("status")).toContainText("added");
  await again.getByRole("button", { name: "Undo" }).click();
  await page.keyboard.press("Escape");

  // Routines page and editor.
  await page.goto("/nutrition/routines");
  await expect(page.getByRole("heading", { name: "Daily routines" })).toBeVisible();
  await page.waitForTimeout(300);
  await shot(page, "routines"); await axe(page); await noOverflow(page);
  await page.locator('main a[href^="/nutrition/routines/"]').first().click();
  await expect(page.getByLabel("Routine name")).toBeVisible();
  const amount = page.getByLabel(/^Amount of /).first();
  const value = String(120 + own); // own value per project (shared database)
  await amount.fill(value);
  await page.getByRole("button", { name: /Save 1 changed amount/ }).click();
  await expect(page.locator("main").getByRole("status")).toContainText("Amounts saved");
  await expect(page.getByLabel(/^Amount of /).first()).toHaveValue(value);
  await page.waitForTimeout(300);
  await shot(page, "routine-editor"); await axe(page); await noOverflow(page);

  // Supplements: tick one off, undo, history.
  await page.goto("/nutrition/supplements");
  await expect(page.getByRole("heading", { name: "Supplements" })).toBeVisible();
  const b = page.getByRole("button", { name: "Mark Supplement B (demo) as taken" });
  await b.click();
  await expect(page.getByRole("button", { name: "Undo Supplement B (demo) taken" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Undo Supplement B (demo) taken" }).click();
  await expect(page.getByRole("button", { name: "Mark Supplement B (demo) as taken" })).toBeVisible();
  await expect(page.getByText("Last 4 weeks")).toBeVisible();
  await page.waitForTimeout(300);
  await shot(page, "supplements"); await axe(page); await noOverflow(page);

  // Generic foods in the library.
  await page.goto("/nutrition/foods");
  await page.getByText("Rice, pasta and grains").click();
  await expect(page.getByRole("button", { name: /Witte rijst, gekookt from favourites|Witte rijst, gekookt to favourites/ })).toBeVisible();
  await expect(page.getByText(/ANSES-CIQUAL/)).toBeVisible();
  await axe(page); await noOverflow(page);
});

test("routines and supplements APIs refuse unauthenticated requests", async ({ request }) => {
  expect((await request.post("/api/food/routines", { data: { action: "delete", id: crypto.randomUUID() } })).status()).toBe(401);
  expect((await request.post("/api/supplements", { data: { action: "takeAll", date: "2026-01-01", confirm: true } })).status()).toBe(401);
});
