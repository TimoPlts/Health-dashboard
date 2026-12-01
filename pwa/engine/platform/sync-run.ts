/**
 * Browser replacement for src/server/sync/run.ts (same exports). The same steps as Windows, using the shared
 * engine: close interrupted runs, sync every Google stream (checkpoints in sync_state, so an interrupted backfill
 * continues where it stopped), profile, derived metrics, optional Hevy. Not here: the file lock (the database
 * worker is the only writer, guaranteed by a Web Lock), automatic file backups and file retention.
 * Runs only while the app is open; iOS gives web apps no background execution.
 */
import type { DB } from "../../../src/server/db/client";
import { env } from "./env";
import { getConnection, getGoogleAccessToken, getHevyApiKey } from "./connections";
import { GoogleHealthClient } from "../../../src/server/providers/google/client";
import { HevyClient } from "../../../src/server/providers/hevy/client";
import { closeInterruptedRuns, syncGoogle, syncHevy, describeError, type SyncLogger } from "../../../src/server/sync/engine";
import { computeDerived, datesNeedingDerive } from "../../../src/server/analytics/derive";
import { setSetting } from "../../../src/server/settings";
import { offsetMs } from "../../../src/lib/time";
import { todayDate } from "../../../src/server/queries";

let running: Promise<unknown> | undefined;
let startedAt: number | undefined;
/** Progress lines for the page (no health values: stream names, counts, errors). */
let progress: ((line: string) => void) | null = null;
export function onSyncProgress(f: ((line: string) => void) | null) { progress = f; }

export const isSyncRunning = () => !!running;
export const syncStartedAt = () => startedAt;
export const lockOwnerAlive = () => false;

export function syncAll(db: DB, trigger: string, log?: SyncLogger) {
  if (running) return running;
  const out: Record<string, unknown> = {};
  const say: SyncLogger = {
    info: (m: string) => { log?.info(m); progress?.(m); },
    warn: (m: string) => { log?.warn(m); progress?.(`⚠ ${m}`); },
  } as SyncLogger;
  running = (async () => {
    closeInterruptedRuns(db);
    const tz = env().HOME_TIME_ZONE;
    if (getConnection(db, "google")?.status === "connected" || getConnection(db, "google")?.status === "reauth_required") {
      const client = new GoogleHealthClient(() => getGoogleAccessToken(db), {}, async () => { await getGoogleAccessToken(db, { force: true }); });
      out.google = await syncGoogle(db, client, { backfillDays: env().BACKFILL_DAYS, trigger, log: say, timeZone: tz });
      try {
        const p = await client.getProfile();
        if (typeof p.age === "number") setSetting(db, "profileAge", p.age);
      } catch (e) { say.warn(`profile: ${describeError(e)}`); }
      const fb = Math.round(offsetMs(Date.now(), tz) / 1000);
      const dates = datesNeedingDerive(db, todayDate(), 3, fb);
      const d = computeDerived(db, dates, tz);
      say.info(`derived metrics: ${d.days} days`);
    }
    const hevyKey = getHevyApiKey(db);
    if (hevyKey) out.hevy = await syncHevy(db, new HevyClient(hevyKey), { trigger, log: say });
    return out;
  })().finally(() => { running = undefined; startedAt = undefined; });
  startedAt = Date.now();
  return running;
}
