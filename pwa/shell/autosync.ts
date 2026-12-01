/**
 * Automatic sync on the phone, while the app is open (iOS gives web apps no background time): every minute, and when
 * the app comes to the foreground, a sync starts if the Automatic sync interval from Settings has passed, the app is
 * online and visible, and Google access from an earlier tap is still valid. It never opens Google's sign-in on its
 * own (that needs a tap), and does nothing while a sync runs.
 */
import { call } from "./engine";

type Status = { running: boolean; lastSuccess: { google: number | null }; schedule?: { intervalMinutes?: number } };
let busy = false;
async function tick() {
  if (busy || document.visibilityState !== "visible" || !navigator.onLine) return;
  busy = true;
  try {
    const st = (await fetch("/api/sync", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as Status | null;
    const every = st?.schedule?.intervalMinutes ?? 0;
    if (!st || st.running || !every) return;
    if (st.lastSuccess.google && Date.now() - st.lastSuccess.google < every * 60_000) return;
    if (!(await call<boolean>("googleTokenValid").catch(() => false))) return;
    await fetch("/api/sync", { method: "POST" }).catch(() => null);
  } finally { busy = false; }
}
export function startAutoSync() {
  setInterval(() => void tick(), 60_000);
  document.addEventListener("visibilitychange", () => void tick());
}
