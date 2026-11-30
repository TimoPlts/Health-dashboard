/**
 * Release browser pass over the PRODUCTION build (`npm run build` first): opens every page reachable from Today on
 * the FICTIONAL demo database in Chromium and fails on any Content-Security-Policy violation, page error or console
 * error. Outbound connections are refused by the server; the browser only talks to 127.0.0.1.
 *   npm run db:seed-demo && npx tsx scripts/release/browser-pass.ts
 */
import { chromium } from "@playwright/test";
import { startPerfServer } from "../perf/server";
import { crawl } from "./crawl";

const s = await startPerfServer(process.argv[2] ?? "data/demo.db", 3250);
let problems = 0, pages = 0;
const browser = await chromium.launch();
try {
  const cookie = await s.login();
  const urls = [...(await crawl(s, cookie))].filter(([, st]) => st === 200).map(([p]) => p);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const [name, value] = cookie.split(";")[0]!.split("=");
  await ctx.addCookies([{ name: name!, value: value!, url: s.base }]);
  // CSP violations are reported to the page as events; collect them before any script runs.
  await ctx.addInitScript({ content: "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));" });
  const page = await ctx.newPage();
  const issues: string[] = [];
  page.on("pageerror", (e) => issues.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") issues.push(`console: ${m.text()}`); });
  page.on("request", (r) => { if (!r.url().startsWith(s.base) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) issues.push(`external request: ${r.url()}`); });
  for (const u of urls) {
    issues.length = 0;
    await page.goto(s.base + u, { waitUntil: "networkidle" });
    await page.waitForTimeout(150);
    const csp = await page.evaluate("window.__csp") as string[];
    const all = [...csp.map((c) => `CSP: ${c}`), ...issues];
    pages++;
    if (all.length) { problems += all.length; console.log(`  ${u}\n    ${all.join("\n    ")}`); }
  }
} finally { await browser.close(); await s.stop(); }
console.log(`browser pass: ${pages} pages, ${problems} problem(s)`);
process.exit(problems || pages === 0 ? 1 : 0);
