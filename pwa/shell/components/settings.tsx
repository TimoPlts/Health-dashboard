"use client";
/** Phone-specific parts of Settings: Google sign-in, app version / updates / storage, encrypted backups. */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Glass, cx } from "../../../src/ui/kit";
import { fmtRelative } from "../../../src/ui/format";
import { call, syncProgress } from "../engine";
import { clientId, connectGoogle, defaultClientId, disconnectGoogle, savedClientId, setClientId } from "../google";
import { updates, checkForUpdate, restartIntoUpdate } from "../updates";
import { decryptBackup, encryptBackup, readBackupHeader, BackupError, MIN_PASSPHRASE } from "../../../src/lib/backup-crypto";

declare const APP_VERSION: string;
const btn = "pressable h-10 rounded-full bg-[var(--fill-2)] px-4 text-[14px] font-semibold disabled:opacity-50";
const primary = "pressable h-10 rounded-full bg-tint px-4 text-[14px] font-semibold text-on-tint disabled:opacity-50";
const input = "h-11 w-full rounded-[12px] border border-[var(--hairline)] bg-[var(--fill)] px-3 text-[16px]";
const Line = ({ k, children }: { k: string; children: ReactNode }) => <div className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]"><span className="shrink-0 font-semibold">{k}</span><span className="min-w-0 truncate text-right text-ink-2">{children}</span></div>;

export function GoogleConnection({ status }: { status: string | null; scopes?: string | null }) {
  const router = useRouter();
  const [id, setId] = useState(clientId());
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connect = async (prompt: "" | "select_account") => {
    setBusy(true); setMsg("Waiting for Google…");
    const r = await connectGoogle(prompt);
    setBusy(false);
    setMsg(r.ok ? (r.allScopes ? "Connected. Tap Sync to import your data." : "Connected, but not every permission was granted: some data cannot be synced.") : r.error);
    router.refresh();
  };
  return (
    <div className="mt-3 flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-[13px] text-ink-2">OAuth client ID (Web application; a public identifier, kept on this iPhone)
        <span className="flex gap-2">
          <input className={input} value={id} onChange={(e) => setId(e.target.value)} placeholder="…apps.googleusercontent.com" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label="OAuth client ID" />
          <button type="button" className={btn} onClick={() => {
            // Saving the installation's own ID (or an empty field) keeps using the default, so a later release can update it.
            const v = id.trim() === defaultClientId() ? "" : id;
            if (!setClientId(v)) { setMsg("That is not an OAuth client ID."); return; }
            setId(clientId());
            setMsg(v ? "Client ID saved on this iPhone." : defaultClientId() ? "Using the client ID provided with this installation." : "Client ID removed.");
          }}>Save</button>
        </span>
      </label>
      {!savedClientId() && defaultClientId() && <p className="-mt-1 text-[12px] text-ink-3">Provided with this installation: just tap Connect Google.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy} onClick={() => void connect("")}>{status === "connected" ? "Renew access" : status === "reauth_required" ? "Reconnect" : "Connect Google"}</button>
        {status === "connected" && <button type="button" className={btn} disabled={busy} onClick={() => void connect("select_account")}>Use another account</button>}
        {status && status !== "disconnected" && <button type="button" className={btn} disabled={busy} onClick={async () => { const revoked = await disconnectGoogle(); await fetch("/api/connections/google/disconnect", { method: "POST" }); setMsg(revoked ? "Disconnected and access revoked at Google." : "Disconnected. To revoke at Google too, see myaccount.google.com/permissions."); router.refresh(); }}>Disconnect</button>}
      </div>
      {msg && <p role="status" className="text-[13px] text-ink-2">{msg}</p>}
      <p className="text-[12px] text-ink-3">Sign-in gives access for about an hour, kept in memory only. Syncing later asks again with one tap (usually no new consent).</p>
    </div>
  );
}

function useUpdates() { return useSyncExternalStore(updates.subscribe, updates.get); }

export function AppPanel() {
  const u = useUpdates();
  const [storage, setStorage] = useState<{ persisted: boolean | null; usage: number | null; quota: number | null }>({ persisted: null, usage: null, quota: null });
  const [engine, setEngine] = useState<{ engine: string | null; bytes: number } | null>(null);
  const loadStorage = async () => {
    const st = navigator.storage;
    const est = await st?.estimate?.().catch(() => null);
    setStorage({ persisted: (await st?.persisted?.().catch(() => null)) ?? null, usage: est?.usage ?? null, quota: est?.quota ?? null });
  };
  useEffect(() => { void loadStorage(); void call<{ engine: string | null; bytes: number }>("info").then(setEngine).catch(() => null); }, []);
  const mb = (n: number | null) => (n === null ? "—" : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${(n / 1e6).toFixed(1)} MB`);
  return (
    <Glass className="list overflow-hidden">
      <Line k="Version">{APP_VERSION}</Line>
      <div className="px-4 py-3 text-[15px]">
        <div className="flex items-center justify-between gap-3"><span className="font-semibold">Updates</span>
          <span className="flex gap-2">
            {u.phase === "ready" ? <button type="button" className={primary} onClick={() => void restartIntoUpdate()}>Restart</button>
              : <button type="button" className={btn} disabled={u.phase === "checking" || u.phase === "downloading"} onClick={() => void checkForUpdate()}>Check for update</button>}
          </span>
        </div>
        {u.message && <p role="status" className={cx("mt-2 text-[13px]", u.phase === "error" ? "text-danger" : "text-ink-2")}>{u.message}</p>}
        <details className="mt-2 text-[12px] text-ink-3"><summary className="cursor-pointer">Update details</summary>
          <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            <span>Running</span><span>{APP_VERSION}</span><span>Installed worker</span><span>{u.active}</span>
            <span>Published</span><span>{u.deployed}{u.lastCheck ? ` (checked ${new Date(u.lastCheck).toLocaleTimeString()})` : ""}</span>
            <span>Last download</span><span>{u.install ? `${u.install.version}: ${u.install.ok} files${u.install.failed.length ? `, ${u.install.failed.length} failed` : ""}` : "—"}</span>
          </div>
        </details>
      </div>
      <Line k="Storage">{storage.persisted === null ? "—" : storage.persisted ? "Persistent" : "Best effort"} · {mb(storage.usage)} used</Line>
      {storage.persisted === false && <div className="px-4 pb-3"><button type="button" className={btn} onClick={async () => { await navigator.storage.persist().catch(() => false); await loadStorage(); }}>Ask iOS to keep the data</button>
        <p className="mt-2 text-[12px] text-ink-3">iOS grants this to Home Screen apps; without it, data can be removed when the iPhone runs out of space. Keep backups.</p></div>}
      <a href="display-test" onClick={(e) => { e.preventDefault(); history.pushState(null, "", e.currentTarget.href); dispatchEvent(new PopStateEvent("popstate")); }} className="hoverable flex items-center justify-between gap-3 px-4 py-3 text-[15px]"><span className="font-semibold">Display test</span><span className="text-ink-3">For the blurred-header investigation ›</span></a>
      <a href="nutrition/ring-test" onClick={(e) => { e.preventDefault(); history.pushState(null, "", e.currentTarget.href); dispatchEvent(new PopStateEvent("popstate")); }} className="hoverable flex items-center justify-between gap-3 px-4 py-3 text-[15px]"><span className="font-semibold">Ring test</span><span className="text-ink-3">Temporary: nutrition rings ›</span></a>
      <Line k="Database">{engine ? `${engine.engine === "opfs-sahpool" ? "SQLite on this iPhone" : "In memory only (not saved!)"} · ${mb(engine.bytes)}` : "—"}</Line>
    </Glass>
  );
}

function download(bytes: Uint8Array, name: string, type: string) {
  const file = new File([bytes as BlobPart], name, { type });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).then(() => true).catch(() => false);
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return Promise.resolve(true);
}

export function DataPanel({ lastBackupAt }: { lastBackupAt: number | null }) {
  const router = useRouter();
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ bytes: Uint8Array; created: string; kind: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState("");
  const today = new Intl.DateTimeFormat("en-CA").format(new Date());
  const backup = async () => {
    if (pass.length < MIN_PASSPHRASE) { setMsg(`Choose a passphrase of at least ${MIN_PASSPHRASE} characters. Without it the backup cannot be opened.`); return; }
    setBusy(true); setMsg("Encrypting…");
    try {
      const raw = await call<Uint8Array>("exportDb");
      const enc = await encryptBackup(raw, pass, { kind: "sqlite", meta: { app: APP_VERSION } });
      const saved = await download(enc, `baseline-${today}.baseline-backup`, "application/octet-stream");
      if (saved) { await call("setMeta", { key: "lastBackupAt", value: String(Date.now()) }); setMsg("Backup created. Keep it in Files (On My iPhone or iCloud Drive) and remember the passphrase."); router.refresh(); }
      else setMsg("The backup was not saved.");
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setMsg("Checking the file…");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { header } = readBackupHeader(bytes);
      const { payload, meta } = await decryptBackup(bytes, pass);
      setPending({ bytes: payload, created: header.created, kind: meta.source === "windows" ? "Windows data" : "Backup" });
      setMsg(null);
    } catch (e) { setMsg(e instanceof BackupError ? e.message : `This file could not be read: ${(e as Error).message}`); }
    setBusy(false);
  };
  const restore = async () => {
    if (!pending) return;
    setBusy(true); setMsg("Restoring…");
    try { await call("restore", { bytes: pending.bytes }); setPending(null); router.push("/settings?restored=1"); setMsg(null); }
    catch (e) { setMsg(`Nothing was changed: ${(e as Error).message}`); }
    setBusy(false);
  };
  return (
    <Glass className="list overflow-hidden">
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between text-[15px]"><span className="font-semibold">Last backup</span><span className={cx(lastBackupAt && Date.now() - lastBackupAt < 14 * 86_400_000 ? "text-ink-2" : "text-warn")}>{lastBackupAt ? fmtRelative(lastBackupAt) : "never"}</span></div>
        <label className="flex flex-col gap-1 text-[13px] text-ink-2">Backup passphrase (never stored; needed to restore)
          <input className={input} type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} aria-label="Backup passphrase" /></label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={busy} onClick={() => void backup()}>Back up to Files</button>
          <label className={cx(btn, "inline-flex cursor-pointer items-center")}>Restore…<input type="file" className="hidden" aria-label="Backup or Windows data file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} /></label>
          <button type="button" className={btn} disabled={busy} onClick={async () => { const r = await fetch("/api/data/daily-summary"); if (r.ok) await download(new Uint8Array(await r.arrayBuffer()), `baseline-daily-${today}.csv`, "text/csv"); }}>Export CSV</button>
        </div>
        {pending && (
          <div role="alertdialog" aria-label="Replace your data?" className="rounded-[14px] bg-[color-mix(in_oklab,var(--warn)_14%,transparent)] p-3 text-[14px]">
            <p><strong>Replace everything on this iPhone</strong> with this {pending.kind.toLowerCase()} from {new Date(pending.created).toLocaleString()}? Data added since then is lost. Make a backup first if unsure.</p>
            <div className="mt-2 flex gap-2"><button type="button" className={primary} disabled={busy} onClick={() => void restore()}>Replace my data</button><button type="button" className={btn} onClick={() => setPending(null)}>Cancel</button></div>
          </div>
        )}
        {msg && <p role="status" className="text-[13px] text-ink-2">{msg}</p>}
      </div>
      <div className="p-4">
        <p className="text-[13px] text-ink-2">Delete everything Baseline stores on this iPhone. Make a backup first. Type <strong>DELETE</strong> to confirm.</p>
        <div className="mt-2 flex gap-2"><input className={input} value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} aria-label="Type DELETE to confirm" />
          <button type="button" className={cx(btn, "text-danger")} disabled={confirmDelete !== "DELETE" || busy} onClick={async () => { await disconnectGoogle().catch(() => false); await call("deleteAll"); setConfirmDelete(""); router.push("/settings?deleted=1"); }}>Delete</button></div>
      </div>
    </Glass>
  );
}

/** How far back the first Google import goes, and live progress lines while a sync runs (names and counts only). */
export function SyncDetails({ backfillDays }: { backfillDays: number }) {
  const [days, setDays] = useState(String(backfillDays));
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    const on = (e: Event) => setLines((l) => [...l.slice(-5), String((e as CustomEvent).detail)]);
    syncProgress.addEventListener("line", on);
    return () => syncProgress.removeEventListener("line", on);
  }, []);
  return (
    <div className="flex flex-col gap-2 px-4 py-3 text-[15px]">
      <label className="flex items-center justify-between gap-3"><span className="font-semibold">First import goes back</span>
        <select className="h-10 rounded-[12px] bg-[var(--fill-2)] px-3 text-[15px]" value={days} aria-label="First import goes back"
          onChange={async (e) => { setDays(e.target.value); await call("setMeta", { key: "backfillDays", value: e.target.value }); }}>
          <option value="30">30 days</option><option value="90">90 days</option><option value="365">1 year</option><option value="730">2 years</option><option value="1095">3 years</option>
        </select>
      </label>
      <p className="text-[12px] text-ink-3">The first sync imports this much history; it can take several minutes and continues where it stopped if you close the app. Keep Baseline open while it runs.</p>
      {lines.length > 0 && <ul aria-label="Sync progress" className="mt-1 space-y-0.5 text-[12px] text-ink-3">{lines.map((l, i) => <li key={i} className="truncate">{l}</li>)}</ul>}
    </div>
  );
}
