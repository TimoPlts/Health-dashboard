/**
 * Per-page read-model profile against a FICTIONAL stress database: time (cold + median warm), SQL statements executed,
 * distinct statements, and the most repeated statements. Finds slow and repeated database work.
 *
 *   npx tsx scripts/perf/readmodels.ts --db <stress.db> [--runs 5] [--only today,sleep] [--json out.json]
 *
 * Works on a copy of the database in a temporary runtime home; prints SQL shapes and counts, never values.
 */
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const SRC = arg("db"); if (!SRC) throw new Error("--db is required");
const RUNS = Number(arg("runs", "5")), ONLY = arg("only")?.split(","), JSON_OUT = arg("json");
const home = mkdtempSync(path.join(os.tmpdir(), "baseline-rm-"));
const file = path.join(home, "rm.db");
copyFileSync(SRC, file);
Object.assign(process.env, { BASELINE_HOME: home, DATABASE_PATH: file, HOME_TIME_ZONE: "Europe/Brussels", BASELINE_DISABLE_SCHEDULER: "1", DEMO_MODE: "" });

const { loadModels } = await import("./models");
const { models, client, close } = await loadModels();

// ---- statement instrumentation ----
type Stat = { n: number; ms: number };
let stats = new Map<string, Stat>();
const origPrepare = client.prepare.bind(client);
(client as unknown as { prepare: typeof client.prepare }).prepare = ((sql: string) => {
  const st = origPrepare(sql);
  const key = sql.replace(/\s+/g, " ").trim();
  for (const m of ["all", "get", "run", "iterate"] as const) {
    const f = (st as unknown as Record<string, (...a: unknown[]) => unknown>)[m]!.bind(st);
    (st as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => {
      const t = performance.now();
      try { return f(...a); } finally { const s = stats.get(key) ?? { n: 0, ms: 0 }; s.n++; s.ms += performance.now() - t; stats.set(key, s); }
    };
  }
  return st;
}) as typeof client.prepare;

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };
const out: Record<string, unknown> = {};
for (const [name, fn] of models) {
  if (ONLY && !ONLY.some((o) => name.startsWith(o))) continue;
  const t = performance.now(); fn(); const cold = performance.now() - t;
  const warm: number[] = []; let last = new Map<string, Stat>();
  for (let i = 0; i < RUNS; i++) { stats = new Map(); const s = performance.now(); fn(); warm.push(performance.now() - s); last = stats; }
  const executed = [...last.values()].reduce((a, s) => a + s.n, 0);
  const sqlMs = [...last.values()].reduce((a, s) => a + s.ms, 0);
  const repeated = [...last.entries()].filter(([, s]) => s.n > 1).sort((a, b) => b[1].n - a[1].n).slice(0, 3);
  const slowest = [...last.entries()].sort((a, b) => b[1].ms - a[1].ms).slice(0, 2);
  out[name] = { cold, median: median(warm), statements: executed, distinct: last.size, sqlMs, repeated: repeated.map(([k, s]) => ({ n: s.n, sql: k.slice(0, 140) })), slowest: slowest.map(([k, s]) => ({ ms: s.ms, n: s.n, sql: k.slice(0, 140) })) };
  console.log(`${name.padEnd(26)} cold ${cold.toFixed(0).padStart(6)} ms · warm ${median(warm).toFixed(1).padStart(7)} ms · ${String(executed).padStart(5)} stmts (${last.size} distinct, SQL ${sqlMs.toFixed(0)} ms)`);
  for (const [k, s] of repeated) if (s.n >= 5) console.log(`      ×${s.n}  ${k.slice(0, 120)}`);
  for (const [k, s] of slowest) if (s.ms >= 20) console.log(`      ${s.ms.toFixed(0)} ms  ${k.slice(0, 120)}`);
}
console.log(`heap ${(process.memoryUsage().heapUsed / 1e6).toFixed(0)} MB · rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(out, null, 2));
close();
rmSync(home, { recursive: true, force: true });
