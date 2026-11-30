/**
 * End-to-end server performance of the PRODUCTION build against a FICTIONAL stress database (docs/PERFORMANCE.md).
 *
 *   npm run build
 *   npx tsx scripts/perf/http-bench.ts --db <stress.db> [--runs 7] [--port 3210] [--out result.json]
 *
 * Measures startup, cold + warm page renders (median / p90 of `runs`), response sizes, food search, barcode lookup
 * (library hit), a diary quick-log + delete, and server memory. Server setup and network isolation: ./server.ts.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { startPerfServer } from "./server";

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const SRC_DB = arg("db"); if (!SRC_DB) throw new Error("--db is required");
const RUNS = Number(arg("runs", "7")), PORT = Number(arg("port", "3210")), OUT = arg("out");

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };
const p90 = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)]!; };

const srv = await startPerfServer(SRC_DB, PORT);
const BASE = srv.base;
async function timed(url: string, init: RequestInit = {}) {
  const s = performance.now();
  const r = await fetch(url, { redirect: "manual", ...init });
  const body = await r.arrayBuffer();
  return { status: r.status, total: performance.now() - s, bytes: body.byteLength, body };
}

try {
  const auth = { cookie: await srv.login() };
  const post = { ...auth, origin: BASE, "content-type": "application/json" };
  const db = new Database(srv.dbPath, { readonly: true });
  const workoutId = (db.prepare("select id from exercise_sessions where id like 'demo-ex-fitbit-%' order by start_ms desc limit 1").get() as { id: string } | undefined)?.id;
  const foodId = (db.prepare("select id from foods where kind = 'product' order by created_at limit 1").get() as { id: string } | undefined)?.id;
  const libCode = (db.prepare("select code from food_barcodes limit 1").get() as { code: string } | undefined)?.code;
  db.close();

  const pages = [
    "/", "/health", "/sleep", "/training", "/cardio", "/trends", "/progress", "/monitor", "/calendar", "/timeline",
    "/metric/hrv?range=1y", "/metric/steps?range=90d", "/metric/resting_hr?range=30d", "/body", "/weight", "/weight?range=all", "/weight/history",
    "/goals", "/journal", "/reports", "/reports?period=month", "/nutrition", "/nutrition/trends", "/nutrition/trends?range=all", "/nutrition/foods",
    "/settings", "/training/plan", ...(workoutId ? [`/training/${encodeURIComponent(workoutId)}`] : []), ...(foodId ? [`/nutrition/foods/${foodId}`] : []),
  ];
  const pagesOut: Record<string, { cold: number; median: number; p90: number; bytes: number; status: number }> = {};
  for (const p of pages) {
    const cold = await timed(`${BASE}${p}`, { headers: auth });
    const warm: number[] = [];
    for (let i = 0; i < RUNS; i++) warm.push((await timed(`${BASE}${p}`, { headers: auth })).total);
    pagesOut[p] = { cold: cold.total, median: median(warm), p90: p90(warm), bytes: cold.bytes, status: cold.status };
    console.log(`  ${p.padEnd(42)} ${String(cold.status).padEnd(4)} cold ${cold.total.toFixed(0).padStart(6)} ms  warm ${median(warm).toFixed(0).padStart(5)} ms (p90 ${p90(warm).toFixed(0)})  ${(cold.bytes / 1024).toFixed(0)} KB`);
  }

  const api: Record<string, { median: number; p90: number; status: number }> = {};
  const bench = async (name: string, f: () => Promise<{ status: number; total: number }>) => {
    const v: number[] = []; let status = 0;
    for (let i = 0; i < RUNS; i++) { const r = await f(); v.push(r.total); status = r.status; }
    api[name] = { median: median(v), p90: p90(v), status };
    console.log(`  ${name.padEnd(42)} ${String(status).padEnd(4)} median ${median(v).toFixed(0).padStart(5)} ms (p90 ${p90(v).toFixed(0)})`);
  };
  const json = (b: unknown) => ({ method: "POST", headers: post, body: JSON.stringify(b) });
  await bench("POST /api/food/search 'apple' (local)", () => timed(`${BASE}/api/food/search`, json({ q: "apple" })));
  await bench("POST /api/food/search 'fictional oat' (local)", () => timed(`${BASE}/api/food/search`, json({ q: "fictional oat" })));
  if (libCode) await bench("POST /api/food/lookup (library hit)", () => timed(`${BASE}/api/food/lookup`, json({ code: libCode })));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
  await bench("POST /api/food/diary quick-log (+ delete)", async () => {
    const r = await timed(`${BASE}/api/food/diary`, json({ action: "quick", date: today, meal: "snacks", name: "perf (fictional)", values: { kcal: 100 } }));
    const id = (JSON.parse(Buffer.from(r.body).toString()) as { id?: string }).id;
    if (id) await fetch(`${BASE}/api/food/diary`, json({ action: "delete", ids: [id] }));
    return r;
  });

  const rss = srv.rssMb();
  console.log(`  startup ${srv.startupMs.toFixed(0)} ms · server memory after run ${rss ?? "?"} MB`);
  if (OUT) writeFileSync(OUT, JSON.stringify({ db: path.basename(SRC_DB), runs: RUNS, startupMs: srv.startupMs, serverRssMbAfter: rss, pages: pagesOut, api, node: process.version, at: new Date().toISOString() }, null, 2));
} finally {
  await srv.stop();
}
