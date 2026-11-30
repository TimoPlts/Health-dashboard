import { ctx, type Ctx } from "./views";
import { weightHistory } from "./analytics/weight";
import { logMorningWeight } from "./weight";
import { WEIGHT_ERRORS, type DataPort } from "@/lib/port";

/**
 * Server adapter of the DataPort (src/lib/port.ts) for the web app: wraps the existing synchronous read models and
 * commands over better-sqlite3. Server Components call it to load a screen; API routes call it to run a command.
 * Nothing behaves differently from before; it only gives the screen a stable, async seam.
 */
export function serverPort(c: Ctx = ctx()): DataPort {
  return {
    weight: {
      history: async () => weightHistory(c.db, c.fb, c.tz),
      logMorning: async ({ date, kg, note }) => {
        const r = logMorningWeight(c.db, { date, kg, note, today: c.today, nowMs: Date.now(), tz: c.tz, fbOffsetS: c.fb });
        return r.ok ? r : { ok: false, error: WEIGHT_ERRORS[r.reason] };
      },
    },
  };
}
