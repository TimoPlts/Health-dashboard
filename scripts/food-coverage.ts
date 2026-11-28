/**
 * Check how well Open Food Facts covers YOUR products before relying on it. Pass barcodes from your own kitchen:
 *   npm run food:coverage -- 5400141550368 5410000000000 ...
 *   npm run food:coverage -- --file my-barcodes.txt      (one barcode per line; # comments allowed)
 * For each barcode: valid?, found?, calories + protein/carbs/fat complete?, which other values are missing, and any
 * plausibility warnings. Nothing is stored and nothing but the barcode is sent. Requests are spaced 6.5 s apart (under
 * OFF's 15 reads/minute). Compare the printed values with the packaging to judge accuracy.
 */
import { readFileSync } from "node:fs";
import { parseBarcode } from "../src/lib/nutrition/barcode";
import { NUTRIENT_KEYS, problemText } from "../src/lib/nutrition/nutrients";
import { createOffProvider } from "../src/server/food/off-client";
import pkg from "../package.json";

const args = process.argv.slice(2);
const fileIdx = args.indexOf("--file");
const raw = fileIdx >= 0 ? readFileSync(args[fileIdx + 1]!, "utf8").split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean) : args;
if (!raw.length) { console.log("Usage: npm run food:coverage -- <barcode> [...]  |  --file <path>"); process.exit(1); }

const off = createOffProvider({ version: pkg.version });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tally = { invalid: 0, store: 0, found: 0, notFound: 0, complete: 0, incomplete: 0, errors: 0 };

for (const [i, input] of raw.entries()) {
  const b = parseBarcode(input);
  if (!b) { tally.invalid++; console.log(`${input.padEnd(14)}  INVALID (check digit or length)`); continue; }
  if (b.restricted) { tally.store++; console.log(`${b.code.padEnd(14)}  IN-STORE CODE (item ${b.item}): shop-specific, not in any database; link it once in Baseline`); continue; }
  if (i > 0) await sleep(6500);
  const r = await off.lookup(b.code);
  if (r.status === "error") { tally.errors++; console.log(`${b.code.padEnd(14)}  ERROR ${r.error}`); continue; }
  if (r.status === "not_found") { tally.notFound++; console.log(`${b.code.padEnd(14)}  NOT FOUND`); continue; }
  tally.found++;
  const p = r.product, n = p.nutrients;
  const core = n.kcal !== null && n.protein !== null && n.carbs !== null && n.fat !== null;
  if (core) tally.complete++; else tally.incomplete++;
  const missing = NUTRIENT_KEYS.filter((k) => n[k] === null);
  console.log(`${b.code.padEnd(14)}  FOUND  ${core ? "complete " : "INCOMPLETE"}  ${p.name}${p.brand ? ` · ${p.brand}` : ""}`);
  console.log(`${"".padEnd(16)}per 100 ${p.basis === "100ml" ? "ml" : "g"}: ${n.kcal === null ? "?" : Math.round(n.kcal)} kcal${p.energyFromKj ? " (from kJ)" : ""}, P ${n.protein ?? "?"}, C ${n.carbs ?? "?"}, F ${n.fat ?? "?"}${missing.length ? ` · missing: ${missing.join(", ")}` : ""}`);
  for (const pr of p.problems) console.log(`${"".padEnd(16)}warning: ${problemText(pr)}`);
}
console.log(`\n${raw.length} barcodes · found ${tally.found} (complete calories+macros ${tally.complete}, incomplete ${tally.incomplete}) · not found ${tally.notFound} · in-store ${tally.store} · invalid ${tally.invalid} · errors ${tally.errors}`);
console.log("Data: Open Food Facts (openfoodfacts.org), Open Database Licence. Verify against the packaging.");
