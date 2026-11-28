import { readdirSync } from "node:fs";
import path from "node:path";
import type { DB } from "../db/client";

/**
 * Data-quality report (data-quality@1): counts only, never values, so it is safe to print on real data
 * (`npm run check:analytics`). Each line is a known risk from the 0.8.1 audit.
 * - Duplicates: the same measurement from two sources (Fitbit app vs band, Hevy via Apple Health) or re-imports.
 * - Incomplete Fitbit days: heart rate without steps, nights without HRV.
 * - Orphans: rows pointing at something that no longer exists.
 * - Nutrition: entries without calories, planned food left in the past.
 * - Database: integrity check and migration state.
 */
export function dataQuality(db: DB): Record<string, number | string> {
  const c = db.$client;
  const n = (sql: string) => (c.prepare(sql).get() as { n: number | null }).n ?? 0;
  const has = (t: string) => Boolean(c.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(t));
  const out: Record<string, number | string> = {};
  out["sqlite quick_check"] = (c.pragma("quick_check", { simple: true }) as string) ?? "unknown";
  const applied = has("__drizzle_migrations") ? n("select count(*) n from __drizzle_migrations") : 0;
  let shipped = 0;
  try { shipped = readdirSync(path.join(process.cwd(), "src/server/db/migrations")).filter((f) => f.endsWith(".sql")).length; } catch { /* packaged app */ }
  out["migrations applied / shipped"] = `${applied} / ${shipped || "?"}`;

  // Duplicates
  out["HR instants with >1 source"] = n("select count(*) n from (select t_ms from heart_rate_samples group by t_ms having count(*) > 1)");
  out["weigh-ins within 2 min of another source"] = n(`select count(*) n from observations a join observations b
    on a.data_type = 'weight' and b.data_type = 'weight' and a.source_id < b.source_id and abs(a.start_ms - b.start_ms) <= 120000`);
  out["day-streams with >1 source (steps, energy, …; one is used)"] = n(`select count(*) n from (select data_type, date(start_ms / 1000, 'unixepoch') d from observations
    where data_type in ('steps', 'distance', 'active-energy-burned', 'active-zone-minutes', 'floors', 'active-minutes') group by 1, 2 having count(distinct source_id) > 1)`);
  out["overlapping main sleep sessions"] = n(`select count(*) n from sleep_sessions a join sleep_sessions b
    on a.id < b.id and a.is_main = 1 and b.is_main = 1 and a.start_ms < b.end_ms and b.start_ms < a.end_ms`);
  out["overlapping exercise sessions (grouped by Baseline)"] = n(`select count(*) n from exercise_sessions a join exercise_sessions b
    on a.id < b.id and a.start_ms < b.end_ms and b.start_ms < a.end_ms`);

  // Incomplete Fitbit days (last 60 days, by the provider's daily rows)
  const stepDays = n("select count(distinct date((start_ms / 1000) + coalesce(utc_offset_s, 0), 'unixepoch')) n from observations where data_type = 'steps' and start_ms >= (strftime('%s','now') - 60*86400) * 1000");
  const hrDays = n("select count(*) n from daily_metrics where metric = 'hr_day_avg' and date >= date('now', '-60 day')");
  out["days with heart rate / with steps (60 d)"] = `${hrDays} / ${stepDays}`;
  out["main sleep nights (60 d)"] = n("select count(*) n from sleep_sessions where is_main = 1 and end_ms >= (strftime('%s','now') - 60*86400) * 1000");
  out["daily HRV values (60 d)"] = n("select count(*) n from daily_metrics where metric = 'hrv_rmssd_daily' and date >= date('now', '-60 day')");

  // Orphans
  out["workout labels without a session"] = n("select count(*) n from workout_annotations w where not exists (select 1 from exercise_sessions e where e.id = w.session_id)");
  out["habit entries without a habit"] = n("select count(*) n from habit_entries e where not exists (select 1 from habits h where h.id = e.habit_id)");
  if (has("foods")) {
    out["barcodes without a food"] = n("select count(*) n from food_barcodes b where not exists (select 1 from foods f where f.id = b.food_id)");
    out["recipe items without a recipe"] = n("select count(*) n from recipe_items r where not exists (select 1 from foods f where f.id = r.recipe_id)");
    // Nutrition
    out["foods / incomplete (no kcal or macro)"] = `${n("select count(*) n from foods")} / ${n(`select count(*) n from foods where json_extract(nutrients, '$.kcal') is null
      or (basis != 'serving' and (json_extract(nutrients, '$.protein') is null or json_extract(nutrients, '$.carbs') is null or json_extract(nutrients, '$.fat') is null))`)}`;
    out["diary entries / without kcal"] = `${n("select count(*) n from diary_entries")} / ${n("select count(*) n from diary_entries where json_extract(per, '$.kcal') is null")}`;
    out["planned entries on past days"] = n("select count(*) n from diary_entries where status = 'planned' and date < date('now')");
    out["days logged / marked complete"] = `${n("select count(distinct date) n from diary_entries where status = 'eaten'")} / ${n("select count(*) n from diary_days where complete = 1")}`;
    out["cached products / not-found answers"] = `${n("select count(*) n from food_cache where status = 'found'")} / ${n("select count(*) n from food_cache where status = 'not_found'")}`;
  }
  return out;
}
