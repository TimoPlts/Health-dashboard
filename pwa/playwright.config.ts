import { defineConfig, devices } from "@playwright/test";

/**
 * PWA proof-of-concept tests (tests/pwa): two builds (A, and B = A + one migration) served like GitHub Pages under
 * /Health-dashboard/, Chromium with an iPhone-sized viewport in both themes. Desktop Chromium is NOT proof of iPhone
 * behaviour: the physical-device checklist (docs/PWA_DEVICE_CHECKLIST.md) covers that.
 */
const PORT = 3300;
export default defineConfig({
  testDir: "../tests/pwa",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "../test-results/pwa",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure", serviceWorkers: "allow" },
  projects: [
    { name: "iphone-dark", use: { ...devices["iPhone 15 Pro"], browserName: "chromium", colorScheme: "dark" } },
    { name: "iphone-light", use: { ...devices["iPhone 15 Pro"], browserName: "chromium", colorScheme: "light" } },
  ],
  webServer: {
    command: `npx tsx pwa/build.ts --out pwa/dist-a && npx tsx pwa/build.ts --out pwa/dist-b --update-test && npx tsx pwa/serve.ts --port ${PORT} --dir pwa/dist-a`,
    cwd: "..",
    url: `http://127.0.0.1:${PORT}/Health-dashboard/`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
