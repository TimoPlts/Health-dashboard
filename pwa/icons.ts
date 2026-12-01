/** Renders pwa/public/icon.svg to the PNG sizes iOS needs (apple-touch-icon does not accept SVG). Run once: npx tsx pwa/icons.ts */
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
const dir = path.join(import.meta.dirname, "public");
const svg = readFileSync(path.join(dir, "icon.svg"), "utf8");
const browser = await chromium.launch();
for (const size of [180, 512]) {
  const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
  await page.setContent(`<html><body style="margin:0">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: path.join(dir, `icon-${size}.png`), clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
}
await browser.close();
