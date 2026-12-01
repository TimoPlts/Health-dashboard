/**
 * App updates (the mechanism proven on the iPhone with pwa-poc-3, docs/PWA_FEASIBILITY.md §8):
 *  - the browser checks sw.js on launch, when the app returns to the foreground and on "Check for update"
 *    (updateViaCache: "none");
 *  - a new version downloads all its files and takes over only when every file is cached (nothing reloads, the
 *    database is untouched); the page asks a fully downloaded worker to take over too;
 *  - "Restart" lets every pending database command finish, closes the database, then reloads into the new version;
 *  - versions are read from Cache Storage, never by messaging the workers (messages kept them busy and blocked the
 *    takeover in testing).
 */
import { call } from "./engine";

declare const APP_VERSION: string;
export type UpdateState = { phase: "idle" | "checking" | "downloading" | "ready" | "current" | "error"; message: string; active: string; deployed: string; lastCheck: number | null; install: { version: string; ok: number; failed: { asset: string; error: string }[] } | null };

const META = "baseline-meta-app";
let reg: ServiceWorkerRegistration | null = null;
const hadController = typeof navigator !== "undefined" && !!navigator.serviceWorker?.controller;
let state: UpdateState = { phase: "idle", message: "", active: "—", deployed: "—", lastCheck: null, install: null };
const listeners = new Set<() => void>();
const set = (p: Partial<UpdateState>) => { state = { ...state, ...p }; for (const l of listeners) l(); };
export const updates = { get: () => state, subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; } };

async function metaJson<T>(key: string): Promise<T | null> {
  try { const res = await (await caches.open(META)).match(new URL(key, reg?.scope ?? document.baseURI).href); return res ? ((await res.json()) as T) : null; } catch { return null; }
}
const activeVersion = async () => ((await metaJson<string[]>("__versions"))?.at(-1) ?? "").replace(/^baseline-app-/, "") || "—";
async function deployedVersion(): Promise<string> {
  try {
    const r = await fetch("build.json", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return r.ok ? String(((await r.json()) as { version?: string }).version ?? "?") : `HTTP ${r.status}`;
  } catch { return navigator.onLine ? "unreachable" : "offline"; }
}
function takeOver(w: ServiceWorker | null | undefined) { if (w && w.state === "installed" && navigator.serviceWorker.controller) w.postMessage({ type: "SKIP_WAITING" }); }
const settle = (w: ServiceWorker, ms: number) => new Promise<string>((resolve) => {
  const t = setTimeout(() => resolve(`still ${w.state} after ${ms / 1000} s`), ms);
  const check = () => { if (w.state === "activated" || w.state === "redundant") { clearTimeout(t); resolve(w.state); } else if (w.state === "installed") takeOver(w); };
  w.addEventListener("statechange", check); check();
});

async function refresh() { set({ active: reg?.active ? await activeVersion() : "none", install: await metaJson("__install") }); }

export async function startUpdates() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController) void refresh().then(() => set({ phase: "ready", message: `Version ${state.active} is installed. Restart to use it.` })); });
  try {
    reg = (await navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" })) ?? null;
    if (!reg) { set({ phase: "error", message: "This browser does not allow offline support here (private mode or a blocked service worker)." }); return; }
    takeOver(reg.waiting);
    const watch = (w: ServiceWorker | null) => w?.addEventListener("statechange", () => { if (w.state === "installed") takeOver(w); void refresh(); });
    watch(reg.installing);
    reg.addEventListener("updatefound", () => watch(reg!.installing));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void reg?.update().catch(() => undefined); });
    await refresh();
  } catch (e) { set({ phase: "error", message: `Offline support could not start: ${(e as Error).message}` }); }
}

export async function checkForUpdate() {
  if (!reg) { set({ phase: "error", message: "Offline support is not running." }); return; }
  set({ phase: "checking", message: "Checking…" });
  const deployed = await deployedVersion();
  set({ deployed, lastCheck: Date.now() });
  try { await reg.update(); } catch (e) { set({ phase: "error", message: `The check failed: ${(e as Error).message}` }); return; }
  const w = reg.installing ?? reg.waiting;
  if (w) { set({ phase: "downloading", message: "Downloading the new version…" }); await settle(w, 120_000); }
  await refresh();
  if (deployed === APP_VERSION) set({ phase: "current", message: "You have the latest version." });
  else if (state.active === deployed) set({ phase: "ready", message: `Version ${deployed} is installed. Restart to use it.` });
  else if (/offline|unreachable/.test(deployed)) set({ phase: "error", message: "Checking for updates needs internet." });
  else set({ phase: "error", message: `Version ${deployed} could not be installed yet${state.install?.failed.length ? ` (${state.install.failed.length} files failed to download)` : ""}. Your current version keeps working; try again later.` });
}

/** Restart into the installed version: pending database commands finish, the database closes, then reload. */
export async function restartIntoUpdate() {
  set({ message: "Finishing database writes…" });
  await call("close").catch(() => undefined);
  location.reload();
}
