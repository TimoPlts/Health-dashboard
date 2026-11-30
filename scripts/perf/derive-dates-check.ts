/**
 * Equivalence and timing check for datesNeedingDerive (derive-dates@2) against the previous full-scan query, on a
 * copy of a FICTIONAL database. To exercise the "missing derived row" path, derived rows of some days are removed
 * from the copy first.   npx tsx scripts/perf/derive-dates-check.ts --db <stress.db>
 */
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";

const i = process.argv.indexOf("--db");
const home = mkdtempSync(path.join(os.tmpdir(), "baseline-dd-"));
const file = path.join(home, "dd.db");
copyFileSync(process.argv[i + 1]!, file);
const { openDatabase } = await import("../../src/server/db/client");
const { datesNeedingDerive } = await import("../../src/server/analytics/derive");
const { dateRange, shiftDate } = await import("../../src/server/analytics/series");
const db = openDatabase(file);

/** The previous implementation (v0.9.1), kept as the reference. */
function previous(today: string, recentDays: number, fb: number) {
  const have = new Set((db.all(sql`select distinct date from derived_daily where metric = 'hr_worn_min'`) as { date: string }[]).map((r) => r.date));
  const withHr = (db.all(sql.raw(`select distinct date((t_ms + coalesce(utc_offset_s, ${fb}) * 1000) / 1000, 'unixepoch') as date from heart_rate_samples`)) as { date: string }[]).map((r) => r.date);
  const recent = dateRange(shiftDate(today, -recentDays + 1), today);
  return [...new Set([...withHr.filter((d) => !have.has(d)), ...recent])].sort();
}
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
const run = (label: string) => {
  let t = performance.now(); const a = previous(today, 3, 3600); const ta = performance.now() - t;
  t = performance.now(); const b = datesNeedingDerive(db, today, 3, 3600); const tb = performance.now() - t;
  const same = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${label.padEnd(28)} previous ${ta.toFixed(0).padStart(6)} ms · now ${tb.toFixed(1).padStart(7)} ms · ${a.length} dates · ${same ? "IDENTICAL" : "DIFFERENT"}`);
  if (!same) { console.log("  previous:", a.join(" ")); console.log("  now:     ", b.join(" ")); process.exitCode = 1; }
};
run("all days derived");
const days = (db.$client.prepare("select date from derived_daily where metric = 'hr_worn_min' order by date").all() as { date: string }[]).map((r) => r.date);
for (const d of [days[0], days[Math.floor(days.length / 2)], days[days.length - 5]].filter(Boolean)) db.$client.prepare("delete from derived_daily where date = ?").run(d);
run("3 days without derived rows");
db.$client.prepare("delete from derived_daily").run();
run("nothing derived (backfill)");
db.$client.close();
rmSync(home, { recursive: true, force: true });
