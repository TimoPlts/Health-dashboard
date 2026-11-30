/**
 * Client JavaScript shipped by the production build: total and per chunk, raw and gzip (level 9 ≈ what a browser
 * downloads). Run after `npm run build`.   npx tsx scripts/perf/bundle-size.ts [--json out.json]
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const dir = path.join(".next", "static", "chunks");
const files: { file: string; raw: number; gz: number }[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = path.join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith(".js")) { const b = readFileSync(p); files.push({ file: path.relative(dir, p), raw: b.length, gz: gzipSync(b, { level: 9 }).length }); }
  }
};
walk(dir);
files.sort((a, b) => b.gz - a.gz);
const kb = (n: number) => (n / 1024).toFixed(1);
const total = files.reduce((a, f) => ({ raw: a.raw + f.raw, gz: a.gz + f.gz }), { raw: 0, gz: 0 });
console.log(`client JS: ${files.length} chunks · ${kb(total.raw)} KB raw · ${kb(total.gz)} KB gzip`);
for (const f of files.slice(0, 10)) console.log(`  ${kb(f.gz).padStart(7)} KB gz  ${kb(f.raw).padStart(7)} KB  ${f.file}`);
const i = process.argv.indexOf("--json");
if (i > 0) writeFileSync(process.argv[i + 1]!, JSON.stringify({ total, files }, null, 2));
