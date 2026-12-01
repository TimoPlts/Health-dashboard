/**
 * Food search latency (food-search@1) on a copy of a FICTIONAL database: the unified local search for typical
 * queries (Dutch, English, French, typos, partial words, barcodes), median and p95 over repeated runs, plus process
 * memory. Bounded by design: run it under a heap cap and a timeout, e.g.
 *   SEED_STRESS=1 SEED_DAYS=365 SEED_HR_STEP_S=300 SEED_FILE=<tmp>/search.db npx tsx scripts/seed-demo.ts
 *   node --max-old-space-size=2048 --import tsx scripts/perf/search-bench.ts --db <tmp>/search.db [--runs 30] [--only <query>]
 * Some laptops throttle a busy background process after a few seconds (a plain arithmetic loop slows down 5–7× too).
 * For comparable numbers run each query in its own short process with `--only` (the release audit does this).
 */
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const src = arg("db"); if (!src) throw new Error("--db is required");
const RUNS = Number(arg("runs", "30"));
const home = mkdtempSync(path.join(os.tmpdir(), "baseline-search-"));
const file = path.join(home, "s.db");
copyFileSync(src, file);
const { openDatabase } = await import("../../src/server/db/client");
const { searchFoods } = await import("../../src/server/food/search");
const db = openDatabase(file);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
const count = (t: string) => (db.$client.prepare(`select count(*) n from ${t}`).get() as { n: number }).n;
console.log(`foods ${count("foods")} · diary entries ${count("diary_entries")} · cached products ${count("food_cache")} · generic 359`);
const ALL = ["kip", "kipfilet gebakken", "chicken breast", "filet de poulet", "rijst gekookt", "brocolli", "yoghurt", "oat", "fictional apple", "havermout", "skyr", "5410000000001"];
const only = arg("only");
const queries = only ? [only] : ALL;
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))]!;
let peak = 0;
const rows: string[] = [];
const all: number[] = [];
for (const q of queries) {
  searchFoods(db, q, today); // first call (statements prepared, caches warm)
  const ts: number[] = [];
  let n = 0;
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now();
    n = searchFoods(db, q, today).length;
    ts.push(performance.now() - t);
    peak = Math.max(peak, process.memoryUsage().rss);
  }
  all.push(...ts);
  rows.push(`${JSON.stringify(q).padEnd(22)} median ${pct(ts, 0.5).toFixed(1).padStart(5)} ms · p95 ${pct(ts, 0.95).toFixed(1).padStart(5)} ms · ${n} results`);
}
console.log(rows.join("\n"));
console.log(`all queries: median ${pct(all, 0.5).toFixed(1)} ms · p95 ${pct(all, 0.95).toFixed(1)} ms · peak RSS ${Math.round(peak / 1e6)} MB`);
db.$client.close();
rmSync(home, { recursive: true, force: true });
