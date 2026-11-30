/**
 * Browser-side performance of the PRODUCTION build on a FICTIONAL stress database (docs/PERFORMANCE.md):
 * JavaScript downloaded per page, navigation timing, long tasks, JS heap, client-side tab switches and the frame cost
 * of scrubbing charts. Chromium with an iPhone 15 Pro profile and 4× CPU throttling (closer to a phone than a PC).
 *
 *   npm run build
 *   npx tsx scripts/perf/browser-bench.ts --db <stress.db> [--port 3211] [--throttle 4] [--out result.json]
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, devices } from "@playwright/test";
import { startPerfServer } from "./server";

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const SRC_DB = arg("db"); if (!SRC_DB) throw new Error("--db is required");
const PORT = Number(arg("port", "3211")), THROTTLE = Number(arg("throttle", "4")), OUT = arg("out");
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };

const srv = await startPerfServer(SRC_DB, PORT);
const browser = await chromium.launch();
try {
  const cookie = await srv.login();
  const ctxt = await browser.newContext({ ...devices["iPhone 15 Pro"], colorScheme: "dark" });
  await ctxt.addCookies(cookie.split("; ").map((c) => { const [name, ...v] = c.split("="); return { name: name!, value: v.join("="), url: srv.base }; }));
  // Plain string: functions compiled by tsx carry a __name helper that does not exist in the page.
  await ctxt.addInitScript({ content: `
    window.__long = []; window.__ev = [];
    new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { window.__long.push(e.duration); }); }).observe({ type: "longtask", buffered: true });
    addEventListener("pointerdown", function () { window.__ev.push(["down", performance.now()]); }, true);
    var last = "";
    new MutationObserver(function () {
      var h = (document.querySelector("h1") || {}).textContent || "";
      if (h !== last) { last = h; window.__ev.push(["h1:" + h, performance.now()]); }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  ` });
  const page = await ctxt.newPage();
  const cdp = await ctxt.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  await cdp.send("Performance.enable");

  const pages = ["/", "/health", "/sleep", "/training", "/nutrition", "/progress", "/weight", "/metric/hrv?range=1y", "/weight?range=all", "/timeline", "/trends", "/reports"];
  const loads: Record<string, unknown> = {};
  for (const p of pages) {
    const runs: { dcl: number; load: number; js: number; longMs: number; heapMb: number }[] = [];
    for (let i = 0; i < 3; i++) {
      await page.goto(`${srv.base}${p}`, { waitUntil: "load" });
      await page.waitForTimeout(300);
      runs.push(await page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        const js = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((r) => r.initiatorType === "script" || r.name.endsWith(".js"))
          .reduce((a, r) => a + (r.encodedBodySize || r.transferSize || 0), 0);
        const long = ((window as unknown as { __long?: number[] }).__long ?? []).reduce((a, b) => a + b, 0);
        const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
        return { dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, js: js / 1024, longMs: long, heapMb: heap / 1e6 };
      }));
    }
    const r = { dcl: median(runs.map((x) => x.dcl)), load: median(runs.map((x) => x.load)), jsKb: runs[0]!.js, longMs: median(runs.map((x) => x.longMs)), heapMb: median(runs.map((x) => x.heapMb)) };
    loads[p] = r;
    console.log(`  ${p.padEnd(24)} DCL ${r.dcl.toFixed(0).padStart(5)} ms · load ${r.load.toFixed(0).padStart(5)} ms · JS ${r.jsKb.toFixed(0).padStart(4)} KB (first load, compressed) · long tasks ${r.longMs.toFixed(0).padStart(4)} ms · heap ${r.heapMb.toFixed(1)} MB`);
  }

  // Client-side tab switches (the app's own navigation), timed IN the page: tap → the new page's <h1> appears.
  // (Playwright's own click/wait adds hundreds of ms of polling, so its wall clock is not used.)
  await page.goto(`${srv.base}/`, { waitUntil: "load" });
  await page.waitForTimeout(500);
  const tabs: Record<string, number> = {};
  for (const [label, heading] of [["Health", "Health"], ["Training", "Training"], ["Nutrition", "Nutrition"], ["Progress", "Progress"], ["Today", "Today"]] as const) {
    await page.evaluate("window.__ev = []");
    await page.getByRole("navigation").getByRole("link", { name: label, exact: true }).click();
    await page.getByRole("heading", { level: 1, name: heading }).waitFor();
    const ev = (await page.evaluate("window.__ev")) as [string, number][];
    const down = ev.find(([k]) => k === "down")?.[1], shown = ev.find(([k]) => k === `h1:${heading}`)?.[1];
    tabs[label] = down !== undefined && shown !== undefined ? shown - down : NaN;
    await page.waitForTimeout(400);
  }
  console.log(`  tab switch, tap → new page content (ms): ${Object.entries(tabs).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(" · ")}`);

  // Chart scrubbing: 60 pointer moves across the chart, one per frame; mean frame time (16.7 ms = smooth at 60 Hz).
  const scrub: Record<string, number> = {};
  for (const [p, label] of [["/metric/hrv?range=1y", "hrv 1y"], ["/weight?range=all", "weight all"], ["/timeline", "timeline"]] as const) {
    await page.goto(`${srv.base}${p}`, { waitUntil: "load" });
    await page.waitForTimeout(300);
    const chart = page.locator("svg[role=img]").first();
    await chart.scrollIntoViewIfNeeded().catch(() => {});
    const box = await chart.boundingBox();
    if (!box) { console.log(`  scrub ${label}: no chart`); continue; }
    const frames = await page.evaluate(async ({ x, y, w }) => {
      const el = document.elementFromPoint(x + 5, y);
      if (!el) return [];
      const times: number[] = [];
      let last = performance.now();
      for (let i = 0; i < 60; i++) {
        const cx = x + (w * i) / 60;
        el.dispatchEvent(new PointerEvent("pointermove", { clientX: cx, clientY: y, bubbles: true, pointerType: "touch" }));
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        const t = performance.now(); times.push(t - last); last = t;
      }
      return times;
    }, { x: box.x, y: box.y + box.height / 2, w: box.width });
    if (!frames.length) { console.log(`  scrub ${label}: chart not hit-testable`); continue; }
    scrub[label] = median(frames);
    console.log(`  scrub ${label.padEnd(12)} median frame ${median(frames).toFixed(1)} ms · worst ${Math.max(...frames).toFixed(0)} ms`);
  }
  const m = await cdp.send("Performance.getMetrics");
  const heap = m.metrics.find((x) => x.name === "JSHeapUsedSize")?.value ?? 0;
  console.log(`  browser JS heap at end ${(heap / 1e6).toFixed(1)} MB · CPU throttle ${THROTTLE}×`);
  if (OUT) writeFileSync(OUT, JSON.stringify({ db: path.basename(SRC_DB), throttle: THROTTLE, loads, tabs, scrub, heapMbEnd: heap / 1e6, at: new Date().toISOString() }, null, 2));
} finally {
  await browser.close();
  await srv.stop();
}
