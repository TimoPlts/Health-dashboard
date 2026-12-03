"use client";
/**
 * Phone version of src/ui/SyncStatus.tsx and src/ui/SyncButton.tsx (same exports and look). A tap syncs. If Google
 * access has expired (browser apps get no refresh token), the same tap opens Google's sign-in first: Safari only
 * allows that from a tap. States are never blurred: syncing, offline, connect/reconnect needed, failed, partial,
 * or the time of the last successful sync ("never" if there was none). Data is never presented as current when
 * no sync ran.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "../../../src/ui/icons";
import { cx } from "../../../src/ui/kit";
import { call } from "../engine";
import { clientId, connectGoogle } from "../google";

interface Status {
  running: boolean;
  lastSuccess: { google: number | null; hevy: number | null };
  connections: { provider: string; status: string; lastError: string | null }[];
  lastRuns?: { provider: string; status: string; error: string | null }[];
}
const rel = (ms: number | null) => {
  if (!ms) return "never";
  const s = Math.round((Date.now() - ms) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`;
};

function useSync() {
  const router = useRouter();
  const [st, setSt] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const load = useCallback(async () => {
    const r = await fetch("/api/sync", { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r) setSt(r);
    return r as Status | null;
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    addEventListener("online", on); addEventListener("offline", on);
    return () => { removeEventListener("online", on); removeEventListener("offline", on); };
  }, []);
  useEffect(() => {
    if (!(busy || st?.running)) return;
    const id = setInterval(async () => { const r = await load(); if (r && !r.running) { setBusy(false); router.refresh(); } }, 2000);
    return () => clearInterval(id);
  }, [busy, st?.running, load, router]);

  const start = async () => {
    setNote(null);
    if (!navigator.onLine) { setNote("Syncing needs internet. Everything else works offline."); return; }
    if (!clientId()) { router.push("/settings"); return; }
    if (!(await call<boolean>("googleTokenValid"))) {
      const c = await connectGoogle("");
      if (!c.ok) { setNote(c.error); if (c.code === "no_client") router.push("/settings"); return; }
    }
    setBusy(true);
    const r = await fetch("/api/sync", { method: "POST" }).catch(() => null);
    if (!r || !r.ok) { setBusy(false); setNote("The sync could not start."); }
  };
  const google = st?.connections.find((c) => c.provider === "google");
  const running = busy || !!st?.running;
  const lastRun = st?.lastRuns?.find((r) => r.provider === "google");
  const failed = !running && !!lastRun && lastRun.status !== "success" && lastRun.status !== "running";
  const label = running ? "Syncing…" : !online ? "Offline" : !google || google.status === "disconnected" ? "Connect Google"
    : google.status !== "connected" ? "Reconnect" : failed ? (lastRun?.status === "partial" ? "Partly synced" : lastRun?.status === "interrupted" ? "Sync interrupted" : "Sync failed") : `Synced ${rel(st?.lastSuccess.google ?? null)}`;
  const alert = !running && online && (failed || (google && google.status !== "connected"));
  return { start, running, label, alert, note, online, st };
}

export function SyncStatus({ variant = "pill" }: { variant?: "pill" | "button" }) {
  const s = useSync();
  return (
    <button type="button" disabled={s.running} onClick={() => void s.start()}
      className={cx("glass glass-pill pressable inline-flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold", s.alert ? "text-danger" : "text-ink-2")}
      aria-label={`${s.label}. Sync now`} title={s.note ?? undefined}>
      <Icon name={s.alert ? "alert" : "sync"} size={15} strokeWidth={2.2} className={s.running ? "animate-spin [animation-duration:1.2s]" : ""} />
      {variant === "pill" ? <span className="whitespace-nowrap">{s.label.replace(/^Synced /, "")}</span> : "Sync now"}
      {s.note && <span role="status" className="sr-only">{s.note}</span>}
    </button>
  );
}

export function SyncButton({ label }: { label?: string }) {
  const s = useSync();
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button onClick={() => void s.start()} disabled={s.running} aria-label={label ?? "Sync now"}
        className="glass glass-pill pressable inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold disabled:opacity-70" style={{ borderRadius: 999 }}>
        <Icon name="sync" size={16} strokeWidth={2} className={s.running ? "animate-spin [animation-duration:1.4s]" : ""} />
        {s.running ? "Syncing" : label ?? "Sync"}
      </button>
      {s.note && <span role="status" className="text-[12px] text-ink-3">{s.note}</span>}
    </span>
  );
}
