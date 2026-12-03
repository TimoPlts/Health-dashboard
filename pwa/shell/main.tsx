/**
 * Baseline app shell (PWA). Same layout as src/app/layout.tsx; each page is Baseline's own page, rendered by the
 * engine in the worker (pwa/engine/rsc.ts) and rebuilt here with the real client components.
 */
import "./app.css";
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { call } from "./engine";
import { build } from "./wire";
import { nav, useLocationPath, useRefreshTick } from "./router";
import { TabBar } from "../../src/ui/TabBar";
import { startUpdates, updates, restartIntoUpdate } from "./updates";
import { startAutoSync } from "./autosync";
import { applyDiag, applyOffset, readDiag, readOffset } from "./display-diag";
import { useSyncExternalStore } from "react";
import type { Wire } from "../engine/rsc";

declare const APP_VERSION: string;
type Opened = { engine: string; fallbackReason: string | null; created: boolean; version: string; sqlite: string };
type PageResult = { wire?: Wire; title?: string; redirect?: string; notFound?: true };

/** Shown on every page once a new version is installed: Restart closes the database first, then reloads. */
function UpdateBanner() {
  const u = useSyncExternalStore(updates.subscribe, updates.get);
  if (u.phase !== "ready") return null;
  return (
    <div role="status" className="sticky top-0 z-[60] flex items-center justify-between gap-3 bg-[var(--fill-2)] px-4 pb-2 pt-[max(env(safe-area-inset-top),8px)] text-[14px] backdrop-blur">
      <span>{u.message}</span>
      <button type="button" className="pressable h-9 shrink-0 rounded-full bg-tint px-4 font-semibold text-on-tint" onClick={() => void restartIntoUpdate()}>Restart</button>
    </div>
  );
}

/** The tab bar follows the chosen parts of Baseline; re-read after every page change and refresh. */
function useTabs(ready: boolean) {
  const path = useLocationPath();
  const tick = useRefreshTick();
  const [tabs, setTabs] = useState<import("../../src/lib/features").TabId[] | undefined>(undefined);
  useEffect(() => {
    if (!ready) return; // the database opens first (child effects run before the App's "open")
    let off = false;
    void fetch("/api/features").then((r) => (r.ok ? r.json() : null)).then((f) => { if (!off && f?.tabs) setTabs(f.tabs); }).catch(() => undefined);
    return () => { off = true; };
  }, [path, tick, ready]);
  return tabs;
}

function Shell({ children, ready = false }: { children: ReactNode; ready?: boolean }) {
  const tabs = useTabs(ready);
  return (
    <>
      <div className="ambient" aria-hidden="true" />
      <div className="status-scrim" aria-hidden="true" />
      <UpdateBanner />
      <main className="safe-bottom-pad mx-auto w-full max-w-[560px] px-4 lg:max-w-[980px] lg:px-8">{children}</main>
      <TabBar tabs={tabs} />
    </>
  );
}

function Problem({ title, children }: { title: string; children: ReactNode }) {
  return <div role="alert" className="mt-16 rounded-[22px] bg-[var(--fill)] p-5"><h1 className="text-[22px] font-bold">{title}</h1><div className="mt-2 text-[15px] text-ink-2">{children}</div></div>;
}

function Page({ opened }: { opened: Opened }) {
  const path = useLocationPath();
  const tick = useRefreshTick();
  const [shown, setShown] = useState<{ path: string; node: ReactNode } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    call<PageResult>("page", { url: path }).then((r) => {
      if (cancelled) return;
      if (r.redirect) { nav.push(r.redirect, { replace: true }); return; }
      if (r.notFound) { setShown({ path, node: <Problem title="Not found">This page does not exist.</Problem> }); return; }
      document.title = r.title ?? "Baseline";
      setError(null);
      setShown({ path, node: build(r.wire ?? null) });
    }).catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [path, tick]);
  void opened;
  if (error) return <Problem title="This page could not be shown">{error}</Problem>;
  return <>{shown?.node ?? null}</>;
}

function App() {
  const [state, setState] = useState<{ opened?: Opened; error?: { message: string; code: string | null } }>({});
  useEffect(() => {
    call<Opened>("open").then((opened) => setState({ opened })).catch((e: Error & { code?: string | null }) => setState({ error: { message: e.message, code: e.code ?? null } }));
  }, []);
  if (state.error) {
    return <Shell><Problem title={state.error.code === "locked" ? "Baseline is open elsewhere" : "Your data could not be opened"}>
      <p>{state.error.message}</p>
      {state.error.code !== "locked" && <p className="mt-2">Nothing has been deleted or replaced. Try again after closing and reopening Baseline; if it keeps failing, restore your latest encrypted backup in Settings.</p>}
      <button type="button" className="pressable mt-4 h-11 rounded-full bg-[var(--fill-2)] px-5 font-semibold" onClick={() => location.reload()}>Try again</button>
    </Problem></Shell>;
  }
  if (!state.opened) return <Shell><div className="mt-24 text-center text-[15px] text-ink-3" role="status">Opening Baseline…</div></Shell>;
  return <Shell ready><Page opened={state.opened} /></Shell>;
}

document.documentElement.dataset.version = APP_VERSION;
applyDiag(readDiag()); applyOffset(readOffset()); // display test variants (off unless switched on in Settings → App → Display test)
void startUpdates();
startAutoSync();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
