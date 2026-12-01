/**
 * The app's router. Baseline's links and `router.push("/weight")` use app paths ("/weight"); the app itself may be
 * served under a base path (GitHub Pages: "/Health-dashboard/app/"). Paths are translated both ways here.
 */
import { useSyncExternalStore } from "react";

export const BASE = new URL(".", document.baseURI).pathname; // e.g. "/Health-dashboard/app/" (always ends with "/")
/** App path ("/weight?x=1") → browser path ("/Health-dashboard/app/weight?x=1"). */
export const toBrowser = (appPath: string) => (/^[a-z]+:/i.test(appPath) ? appPath : BASE + appPath.replace(/^\//, ""));
/** Browser location → app path. */
export const toApp = (pathname: string, search = "") => `/${pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname.replace(/^\//, "")}`.replace(/\/index\.html$/, "/") + search;

type Listener = () => void;
const listeners = new Set<Listener>();
let current = toApp(location.pathname, location.search);
let refreshTick = 0;
const emit = () => { for (const l of listeners) l(); };
addEventListener("popstate", () => { current = toApp(location.pathname, location.search); emit(); });

export const nav = {
  get path() { return current; },
  get tick() { return refreshTick; },
  push(href: string, opts: { replace?: boolean; scroll?: boolean } = {}) {
    const u = new URL(href, `https://app${current}`);
    if (u.origin !== "https://app") { location.href = href; return; }
    const app = u.pathname + u.search;
    const next = toBrowser(app) + u.hash;
    if (opts.replace) history.replaceState(null, "", next); else history.pushState(null, "", next);
    const changedPage = app.split("?")[0] !== current.split("?")[0];
    current = app;
    if (changedPage && opts.scroll !== false) scrollTo(0, 0);
    emit();
  },
  /** Re-runs the current page (after a change), keeping scroll position. */
  refresh() { refreshTick++; emit(); },
  back() { history.back(); },
  subscribe(l: Listener) { listeners.add(l); return () => listeners.delete(l); },
};

export const useLocationPath = () => useSyncExternalStore(nav.subscribe, () => nav.path);
export const useRefreshTick = () => useSyncExternalStore(nav.subscribe, () => nav.tick);
