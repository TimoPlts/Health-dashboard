import { expect, test } from "@playwright/test";

/**
 * Regression (pwa-poc-1 device test): after a successful Connect, "Test the API" stayed disabled because only the
 * authentication card was re-rendered. Google is replaced by a FAKE sign-in library and FAKE API responses inside
 * this test only (Playwright routes); nothing reaches Google. Also checks that the token never appears in the page,
 * a URL, browser storage or the service-worker cache, and that it is sent only as an Authorization header to
 * health.googleapis.com.
 */
const FAKE_TOKEN = "fake-access-token-for-tests-only-7f3a";
const CLIENT_ID = "123456789-abcdefghijklmnop.apps.googleusercontent.com"; // fictional
const FAKE_GSI = `window.google = { accounts: { oauth2: {
  initTokenClient: (c) => ({ requestAccessToken: () => setTimeout(() => c.callback({ access_token: ${JSON.stringify(FAKE_TOKEN)}, expires_in: Number(sessionStorage.getItem("fakeExpiresIn") || 3600), scope: c.scope }), 20) }),
  hasGrantedAllScopes: () => true,
  revoke: (t, done) => done({ successful: true }),
} } };`;

test("Google: Connect enables the API test; the token is never exposed", async ({ page, context, request }) => {
  expect((await request.post("/__serve?dir=dist-a")).status()).toBe(204);
  const urls: string[] = [];
  const auth: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  await context.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_GSI }));
  const cors = { "access-control-allow-origin": "http://127.0.0.1:3300", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST" };
  await context.route("https://health.googleapis.com/**", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    auth.push(r.request().headers().authorization ?? "");
    const body = r.request().url().endsWith("/identity") ? { healthUserId: "fictional" } : { rollupDataPoints: Array.from({ length: 14 }, () => ({})) };
    return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
  });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1|accounts\.google\.com\/gsi\/client|health\.googleapis\.com)/, (r) => r.abort());

  await page.goto("/Health-dashboard/");
  const g = page.getByRole("region", { name: "Google Health authentication" });
  const api = page.getByRole("region", { name: "Google Health API access" });
  const testButton = api.getByRole("button", { name: "Test the API" });
  await expect(testButton).toBeDisabled();

  await g.getByLabel("OAuth client ID").fill(CLIENT_ID);
  await g.getByRole("button", { name: "Save" }).click();
  await g.getByRole("button", { name: "Connect" }).click();
  await expect(g.getByRole("status")).toHaveText("Connected for 60 min.");
  await expect(g.locator(".chip")).toHaveText("Connected");
  await expect(testButton).toBeEnabled(); // the regression

  await testButton.click();
  await expect(api.locator(".chip")).toHaveText("Pass");
  await expect(api).toContainText("GET users/me/identity: HTTP 200 · identity received (not shown)");
  await expect(api).toContainText("14 day buckets received (values not shown)");
  expect(auth).toEqual([`Bearer ${FAKE_TOKEN}`, `Bearer ${FAKE_TOKEN}`]);
  await expect(api).not.toContainText("fictional"); // the identity itself is never shown

  // The token is nowhere but in memory and the Authorization header.
  const stored = await page.evaluate(async () => {
    const parts = [document.documentElement.outerHTML, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    for (const k of await caches.keys()) for (const req of await (await caches.open(k)).keys()) parts.push(req.url, await (await caches.match(req))!.text().catch(() => ""));
    return parts.join("\n");
  });
  expect(stored).not.toContain(FAKE_TOKEN);
  expect(urls.filter((u) => u.includes(FAKE_TOKEN))).toEqual([]);

  // Revoke disables the API test again; so does an expired token.
  await g.getByRole("button", { name: "Revoke" }).click();
  await expect(g.getByRole("status")).toHaveText("Access revoked at Google.");
  await expect(testButton).toBeDisabled();
  await page.evaluate(() => sessionStorage.setItem("fakeExpiresIn", "1"));
  await page.clock.install();
  await g.getByRole("button", { name: "Connect" }).click();
  await page.clock.runFor(100);
  await expect(testButton).toBeEnabled();
  await page.clock.runFor(61_000); // the 1-minute refresh notices the expiry
  await expect(testButton).toBeDisabled();
  await expect(g.locator(".chip")).toHaveText("Not tested");
});
