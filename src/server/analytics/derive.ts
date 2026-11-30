import { sql } from "drizzle-orm";
import type { DB } from "../db/client";
import * as t from "../db/schema";
import { chooseHrMax, zoneLoad, EDWARDS_VERSION } from "@/lib/metrics/load";
import { civilDayBounds } from "@/lib/time";
import { hrSamples } from "../queries";
import { getSettings } from "../settings";
import { dateRange, shiftDate } from "./series";

/**
 * Recompute derived per-day metrics (layer 3 cache) from stored heart-rate samples:
 *   load_trimp (Edwards), zone1..zone5_min, zone2_min alias, hr_worn_min (minutes covered by samples).
 * HRmax: owner override → Google's model 220 − age (profile age).
 * Days without HR samples get no rows (missing ≠ 0). Days where HRmax is unknown get worn time only.
 */
export function computeDerived(db: DB, dates: string[], timeZone: string): { days: number } {
  const s = getSettings(db);
  const now = Date.now();
  let days = 0;
  for (const date of dates) {
    const [start, end] = civilDayBounds(date, timeZone);
    const samples = hrSamples(db, start, end);
    db.delete(t.derivedDaily).where(sql`${t.derivedDaily.date} = ${date}`).run();
    if (samples.length === 0) continue;
    const hm = chooseHrMax({ override: s.hrMaxOverride, age: s.profileAge });
    const put = (metric: string, value: number, version: string, attrs?: Record<string, unknown>) =>
      db.insert(t.derivedDaily).values({ metric, date, value, version, attrs, computedAt: now })
        .onConflictDoUpdate({ target: [t.derivedDaily.metric, t.derivedDaily.date], set: { value, version, attrs, computedAt: now } }).run();
    // Worn time = sample-covered minutes (gap-capped); uses a nominal HRmax only to run the shared integrator.
    const z = zoneLoad(samples, start, end, hm?.hrMax ?? 200);
    put("hr_worn_min", z.coveredMinutes, EDWARDS_VERSION);
    if (hm) {
      const attrs = { hrMax: Math.round(hm.hrMax), hrMaxSource: hm.source, coverage: z.coverage };
      put("load_trimp", z.trimp, EDWARDS_VERSION, attrs);
      z.zoneMinutes.forEach((m, i) => put(`zone${i + 1}_min`, m, EDWARDS_VERSION, attrs));
    }
    days++;
  }
  return { days };
}

/** Dates to (re)derive after a sync: the last `recentDays` days plus any day with HR samples but no derived row. */
export function datesNeedingDerive(db: DB, today: string, recentDays: number, fbOffsetS: number): string[] {
  const have = new Set((db.all(sql`select distinct date from derived_daily where metric = 'hr_worn_min'`) as { date: string }[]).map((r) => r.date));
  const recent = dateRange(shiftDate(today, -recentDays + 1), today);
  // Days with heart rate but no derived row (derive-dates@2). Same answer as reading the civil date of every sample,
  // which scanned the whole table after each sync (3.7 s at 90 days, growing with history, blocking the server).
  // Now: the time span comes from the t_ms index, and only days WITHOUT a derived row are checked, each with one
  // bounded EXISTS on the same civil-date expression (the window is padded by the widest UTC offset, ±14 h).
  // Two scalar subqueries: SQLite answers a lone min() or max() from the index, but scans the table for both at once.
  const span = db.get(sql`select (select min(t_ms) from heart_rate_samples) as lo, (select max(t_ms) from heart_rate_samples) as hi`) as { lo: number | null; hi: number | null } | undefined;
  const missing: string[] = [];
  if (span?.lo != null && span.hi != null) {
    const PAD = 14 * 3_600_000, fb = Math.trunc(fbOffsetS);
    // "civil date of t is D" ⇔ t + offset ∈ [D 00:00, D+1 00:00) — plain arithmetic instead of date() per row.
    const hasHr = db.$client.prepare(`select 1 from heart_rate_samples where t_ms >= ? and t_ms < ?
      and t_ms + coalesce(utc_offset_s, ${fb}) * 1000 >= ? and t_ms + coalesce(utc_offset_s, ${fb}) * 1000 < ? limit 1`);
    for (const d of dateRange(new Date(span.lo - PAD).toISOString().slice(0, 10), new Date(span.hi + PAD).toISOString().slice(0, 10))) {
      if (have.has(d)) continue;
      const t0 = Date.parse(`${d}T00:00:00Z`), t1 = t0 + 86_400_000;
      // Probe the window of the home offset first (usually a hit on the first row), then the padded window.
      if (hasHr.get(t0 - fb * 1000, t1 - fb * 1000, t0, t1) || hasHr.get(t0 - PAD, t1 + PAD, t0, t1)) missing.push(d);
    }
  }
  return [...new Set([...missing, ...recent])].sort();
}
