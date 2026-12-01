import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests of the complete Baseline PWA (tests/app-pwa), FICTIONAL data only. Two builds (A, and B = a later
 * version) served like GitHub Pages under /Health-dashboard/. Chromium with an iPhone viewport in both themes: this
 * is NOT proof of iPhone behaviour (docs/PWA_MIGRATION.md, verification matrix). Bounded: one worker, timeouts.
 *   npx playwright test -c pwa/app.playwright.config.ts
 */
const PORT = 3340;
export const DEFAULT_CLIENT_ID = "111111111111-fictionaldefaultid.apps.googleusercontent.com"; // fictional
export default defineConfig({
  testDir: "../tests/app-pwa",
  timeout: 180_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "../test-results/app-pwa",
  globalSetup: "../tests/app-pwa/global-setup.ts",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure", serviceWorkers: "allow" },
  projects: [
    { name: "iphone-dark", use: { ...devices["iPhone 15 Pro"], browserName: "chromium", colorScheme: "dark" } },
    { name: "iphone-light", use: { ...devices["iPhone 15 Pro"], browserName: "chromium", colorScheme: "light" } },
  ],
  webServer: {
    // Both builds carry a FICTIONAL default OAuth client ID, like a release with the GOOGLE_CLIENT_ID variable.
    command: `npx tsx pwa/build-app.ts --out pwa/dist-app-a --base /Health-dashboard/ --google-client-id ${DEFAULT_CLIENT_ID} && npx tsx pwa/build-app.ts --out pwa/dist-app-b --base /Health-dashboard/ --variant b --google-client-id ${DEFAULT_CLIENT_ID} && npx tsx pwa/serve.ts --port ${PORT} --dir pwa/dist-app-a`,
    cwd: "..",
    env: { MSYS_NO_PATHCONV: "1", NODE_OPTIONS: "--max-old-space-size=2048" },
    url: `http://127.0.0.1:${PORT}/Health-dashboard/`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
