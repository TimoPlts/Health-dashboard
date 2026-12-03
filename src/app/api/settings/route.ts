import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { db } from "@/server/db/client";
import { deleteSetting, getSettings, setSetting } from "@/server/settings";
import { resolveLayout, type TodayLayout } from "@/lib/today-layout";
import { METRICS } from "@/server/analytics/registry";
import { rescheduleFromSettings } from "@/server/sync/scheduler";
import { computeDerived } from "@/server/analytics/derive";
import { env } from "@/server/env";
import { sql } from "drizzle-orm";
import { WEEK_INDICATORS } from "@/lib/week-strip";

const Body = z.object({
  sleepNeedMin: z.number().int().min(300).max(660).optional(),
  hrMaxOverride: z.number().int().min(120).max(230).nullable().optional(),
  autoSyncMinutes: z.number().int().refine((v) => [0, 15, 30, 60, 120, 240].includes(v)).optional(),
  rawRetentionDays: z.number().int().refine((v) => [0, 30, 90, 365].includes(v)).optional(),
  backupKeep: z.number().int().refine((v) => [0, 7, 14, 30].includes(v)).optional(),
  /** Partial goals update; null clears a goal. */
  goals: z.object({
    stepsDaily: z.number().int().min(500).max(100_000).nullable(),
    activeMinDaily: z.number().int().min(5).max(600).nullable(),
    azmWeekly: z.number().int().min(10).max(2000).nullable(),
    zone2WeeklyMin: z.number().int().min(10).max(2000).nullable(),
    cardioSessionsWeekly: z.number().int().min(1).max(21).nullable(),
    sleepMin: z.number().int().min(300).max(660).nullable(),
    bedtimeMin: z.number().int().min(0).max(1439).nullable(),
    wakeMin: z.number().int().min(0).max(1439).nullable(),
    weightKg: z.number().min(30).max(300).nullable(),
  }).partial().optional(),
  weekStrip: z.enum(WEEK_INDICATORS).optional(),
  todayLayout: z.object({
    order: z.array(z.string().max(32)).max(20),
    hidden: z.array(z.string().max(32)).max(20),
    favorites: z.array(z.string().max(40)).max(8),
  }).nullable().optional(),
});

/** Update owner preferences. Changing HRmax recomputes derived zone/load metrics for all days. */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "invalid settings" }, { status: 400 });
  const d = db();
  if (p.data.sleepNeedMin !== undefined) setSetting(d, "sleepNeedMin", p.data.sleepNeedMin);
  if (p.data.rawRetentionDays !== undefined) setSetting(d, "rawRetentionDays", p.data.rawRetentionDays);
  if (p.data.backupKeep !== undefined) setSetting(d, "backupKeep", p.data.backupKeep);
  if (p.data.weekStrip !== undefined) setSetting(d, "weekStrip", p.data.weekStrip);
  if (p.data.goals) setSetting(d, "goals", { ...getSettings(d).goals, ...p.data.goals });
  if (p.data.todayLayout === null) deleteSetting(d, "todayLayout"); // reset to the default layout
  else if (p.data.todayLayout) setSetting(d, "todayLayout", resolveLayout(p.data.todayLayout as Partial<TodayLayout>, new Set(METRICS.map((m) => m.id))));
  if (p.data.autoSyncMinutes !== undefined) { setSetting(d, "autoSyncMinutes", p.data.autoSyncMinutes); rescheduleFromSettings(); }
  if (p.data.hrMaxOverride !== undefined) {
    setSetting(d, "hrMaxOverride", p.data.hrMaxOverride);
    const dates = (d.all(sql`select distinct date from derived_daily where metric = 'hr_worn_min'`) as { date: string }[]).map((r) => r.date);
    computeDerived(d, dates, env().HOME_TIME_ZONE);
  }
  return NextResponse.json({ ok: true });
}
