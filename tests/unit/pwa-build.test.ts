import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// The static build is reproducible: two builds of the same sources are byte-identical (build.json lists a digest of
// every file), and the page carries a strict Content-Security-Policy without inline script.
describe("PWA static build", () => {
  it("is reproducible and has a strict CSP", () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), "baseline-pwa-build-"));
    try {
      const run = (out: string) => execFileSync(process.execPath, ["--import", "tsx", "pwa/build.ts", "--out", out], { stdio: "pipe", timeout: 120_000 });
      run(path.join(tmp, "a")); run(path.join(tmp, "b"));
      const a = readFileSync(path.join(tmp, "a", "build.json"), "utf8");
      expect(readFileSync(path.join(tmp, "b", "build.json"), "utf8")).toBe(a);
      const html = readFileSync(path.join(tmp, "a", "index.html"), "utf8");
      const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)![1]!;
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("script-src 'self' https://accounts.google.com/gsi/client;");
      expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/);
      expect(html).not.toMatch(/<script>(?!<)/); // no inline script
      const sw = readFileSync(path.join(tmp, "a", "sw.js"), "utf8");
      expect(sw).not.toMatch(/googleapis|openfoodfacts/); // the service worker never deals with health or food APIs
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 240_000);
});
