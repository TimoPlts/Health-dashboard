/**
 * Output equivalence check for refactors and optimisations: writes the full output of every read model (models.ts)
 * for a FICTIONAL database as canonical JSON. Run it with the code before and after a change on the same database
 * and the same day, then compare the two files:
 *   npx tsx scripts/perf/snapshot.ts --db <stress.db> --out before.json   (old checkout)
 *   npx tsx scripts/perf/snapshot.ts --db <stress.db> --out after.json    (new checkout)
 *   npx tsx scripts/perf/snapshot.ts --compare before.json after.json [--ignore "health index.*.days"]
 * --ignore takes a path pattern (`*` = any one segment) for intended differences, which are then reported separately.
 */
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
// Maps, Sets and Dates become plain JSON; keys are sorted so the file is canonical.
const canon = (v: unknown): unknown => {
  if (v instanceof Map) return Object.fromEntries([...v.entries()].map(([k, x]) => [String(k), canon(x)]).sort(([a], [b]) => String(a).localeCompare(String(b))));
  if (v instanceof Set) return [...v].map(canon);
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  if (typeof v === "number" && !Number.isFinite(v)) return String(v);
  return v;
};

if (process.argv.includes("--compare")) {
  const i = process.argv.indexOf("--compare");
  const [a, b] = [JSON.parse(readFileSync(process.argv[i + 1]!, "utf8")), JSON.parse(readFileSync(process.argv[i + 2]!, "utf8"))] as Record<string, unknown>[];
  let diffs = 0, ignored = 0;
  const esc = (p: string) => p.replace(/[.*+?^${}()|[\]\\]/g, (ch) => `\\${ch}`);
  const ign = arg("ignore") ? new RegExp(`^${arg("ignore")!.split(".").map((p) => (p === "*" ? "[^.]+" : esc(p))).join("\\.")}$`) : null;
  const walk = (x: unknown, y: unknown, at: string) => {
    if (diffs > 40) return;
    if (ign?.test(at)) { if (JSON.stringify(x) !== JSON.stringify(y)) ignored++; return; }
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) === !Array.isArray(y)) {
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${at}.${k}`);
      return;
    }
    diffs++; console.log(`  differs at ${at}: ${JSON.stringify(x)?.slice(0, 100)} → ${JSON.stringify(y)?.slice(0, 100)}`);
  };
  for (const k of new Set([...Object.keys(a!), ...Object.keys(b!)])) walk(a![k], b![k], k);
  console.log(diffs ? `${diffs} difference(s)` : `identical: ${Object.keys(a!).length} read models${ignored ? ` (${ignored} intended difference(s) at "${arg("ignore")}" ignored)` : ""}`);
  process.exit(diffs ? 1 : 0);
}

const SRC = arg("db"), OUT = arg("out");
if (!SRC || !OUT) throw new Error("--db and --out are required");
const home = mkdtempSync(path.join(os.tmpdir(), "baseline-snap-"));
const file = path.join(home, "snap.db");
copyFileSync(SRC, file);
Object.assign(process.env, { BASELINE_HOME: home, DATABASE_PATH: file, HOME_TIME_ZONE: "Europe/Brussels", BASELINE_DISABLE_SCHEDULER: "1", DEMO_MODE: "" });
const { loadModels } = await import("./models");
const { models, close } = await loadModels();
const out: Record<string, unknown> = {};
for (const [name, fn] of models) out[name] = canon(fn());
writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${Object.keys(out).length} read models to ${OUT}`);
close();
rmSync(home, { recursive: true, force: true });
