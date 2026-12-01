/**
 * Baseline PWA feasibility dashboard. Ten test cards (docs/PWA_FEASIBILITY.md §Gates) and an offline logging
 * section. Diagnostics never show health values from Google; the logging section shows only what you type in.
 */
import "./app.css";
import * as google from "./google";
import * as food from "./food";
import { encryptBackup, decryptBackup, readBackupHeader, BackupError, MIN_PASSPHRASE } from "../../src/lib/backup-crypto";

declare const APP_VERSION: string;

// ---------------------------------------------------------------------------------------------------------------
// Database worker RPC

const worker = new Worker(new URL(WORKER_URL, location.href), { type: "module" });
declare const WORKER_URL: string;
let seq = 0;
const waiting = new Map<number, { res: (v: unknown) => void; rej: (e: Error) => void }>();
worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
  const w = waiting.get(e.data.id); if (!w) return; waiting.delete(e.data.id);
  if (e.data.ok) w.res(e.data.result); else w.rej(new Error(e.data.error));
};
function db<T = unknown>(cmd: string, args?: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  const id = ++seq;
  return new Promise<T>((res, rej) => { waiting.set(id, { res: res as (v: unknown) => void, rej }); worker.postMessage({ id, cmd, args }, transfer); });
}

// ---------------------------------------------------------------------------------------------------------------
// Tiny DOM helpers (no framework; CSP-friendly: no inline styles or handlers in markup)

type Child = Node | string | null | undefined | false;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | ((e: Event) => void)> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "function") n.addEventListener(k.slice(2), v as EventListener);
    else if (v === true) n.setAttribute(k, "");
    else if (v !== false) n.setAttribute(k, v);
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const rows = (r: [string, string][]) => el("div", { class: "rows" }, ...r.map(([a, b]) => el("div", { class: "row" }, el("span", {}, a), el("span", {}, b))));
type State = "pass" | "fail" | "untested" | "info";
const LABEL: Record<State, string> = { pass: "Pass", fail: "Fail", untested: "Not tested", info: "Check" };

interface Card { root: HTMLElement; set(state: State, text?: string): void; body: HTMLElement }
function card(n: number | string, title: string): Card {
  const chip = el("span", { class: "chip untested" }, LABEL.untested);
  const body = el("div", { class: "rows" });
  const root = el("section", { class: "card", "aria-label": title }, el("div", { class: "head" }, el("h2", {}, el("span", { class: "n" }, String(n)), title), chip), body);
  return { root, body, set(state, text) { chip.className = `chip ${state}`; chip.textContent = text ?? LABEL[state]; } };
}
const fill = (c: Card, ...kids: Child[]) => { c.body.replaceChildren(...kids.filter(Boolean) as Node[]); };

const today = () => new Intl.DateTimeFormat("en-CA").format(new Date());
const offsetS = () => -new Date().getTimezoneOffset() * 60;
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const fmtBytes = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const fmtDate = (ms: number) => new Date(ms).toLocaleString();

// ---------------------------------------------------------------------------------------------------------------

const main = el("main");
document.body.append(main);
main.append(el("header", {}, el("img", { src: "icon-180.png", alt: "" }),
  el("div", {}, el("h1", {}, "Baseline"), el("div", { class: "sub" }, `Standalone PWA feasibility · ${APP_VERSION}`))));
const updateBanner = el("div", { class: "banner hidden", role: "status" });
const errorBanner = el("div", { class: "banner warn hidden", role: "alert" });
main.append(updateBanner, errorBanner,
  el("p", { class: "note" }, "A proof of concept, separate from your Baseline app. Use fictional values. Everything stays on this device; Google and Open Food Facts are only contacted when you tap their buttons."));

const c1 = card(1, "Standalone installation");
const c2 = card(2, "Persistent storage");
const c3 = card(3, "Database operations");
const c4 = card(4, "Offline launch");
const c5 = card(5, "Google Health authentication");
const c6 = card(6, "Google Health API access");
const c7 = card(7, "Open Food Facts lookup");
const c8 = card(8, "Camera barcode scanning");
const c9 = card(9, "Backup and restore");
const c10 = card(10, "Update persistence");
const cLog = card("·", "Offline logging (G5)");
main.append(el("div", { class: "section" }, "Feasibility tests"), c1.root, c2.root, c3.root, c4.root, c5.root, c6.root, c7.root, c8.root, c9.root, c10.root,
  el("div", { class: "section" }, "Daily use without internet"), cLog.root);

function showError(msg: string) { errorBanner.textContent = msg; errorBanner.classList.remove("hidden"); }

// --- 1. Standalone ----------------------------------------------------------------------------------------------
function renderStandalone() {
  const s = standalone();
  c1.set(s ? "pass" : "untested", s ? "Pass" : "Open from Home Screen");
  fill(c1, rows([["Display mode", s ? "standalone (Home Screen app)" : "browser tab"], ["Theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"]]),
    !s && el("p", { class: "note" }, "In Safari: Share → Add to Home Screen → Add. Then open Baseline from the Home Screen icon. The Home Screen app has its own storage, separate from Safari."));
}

// --- 2. Persistent storage --------------------------------------------------------------------------------------
async function renderStorage(requested = false) {
  const st = navigator.storage;
  if (!st?.persisted) { c2.set("fail", "Not supported"); fill(c2, rows([["StorageManager", "missing"]])); return; }
  const persisted = await st.persisted();
  const est = await st.estimate?.().catch(() => null);
  c2.set(persisted ? "pass" : requested ? "info" : "untested", persisted ? "Persistent" : requested ? "Best effort" : undefined);
  fill(c2, rows([["persisted()", String(persisted)], ["Used / quota", est?.usage !== undefined && est.quota ? `${fmtBytes(est.usage)} of ${fmtBytes(est.quota)}` : "—"]]),
    !persisted && el("div", { class: "actions" }, el("button", { onclick: async () => { const ok = await st.persist(); await renderStorage(true); if (!ok) c2.set("info", "Refused"); } }, "Request persistent storage")),
    el("p", { class: "note" }, "WebKit grants persistence by heuristics, e.g. for Home Screen apps. Without it the data is 'best effort' and can be evicted under storage pressure; keep encrypted backups."));
}

// --- 3. Database ------------------------------------------------------------------------------------------------
interface DbInfo { engine: string; fallbackReason: string | null; sqlite: string; appliedNow: string[]; tables: number; baselineTables: number; migrations: string[]; createdAt: number | null; createdVersion: string | null; bytes: number; rows: Record<string, number> }
interface LaunchInfo { launches: number; offlineLaunches: number; standaloneLaunches: number; versions: string[] }
let dbInfo: DbInfo | null = null;
let launch: LaunchInfo | null = null;
const startedAt = Date.now();

function renderDb(steps?: { name: string; ok: boolean; detail: string; ms: number }[]) {
  if (!dbInfo || !launch) return;
  const survived = dbInfo.createdAt !== null && dbInfo.createdAt < startedAt && launch.launches > 1;
  // The self-test result is remembered on this device (no health data), so a restart can complete the card.
  if (steps) { try { if (steps.every((s) => s.ok)) localStorage.setItem("baseline.selfTest", "ok"); else localStorage.removeItem("baseline.selfTest"); } catch { /* private mode */ } }
  let remembered = false; try { remembered = localStorage.getItem("baseline.selfTest") === "ok"; } catch { /* private mode */ }
  const okSteps = steps ? steps.every((s) => s.ok) : remembered ? true : null;
  c3.set(okSteps === false ? "fail" : okSteps && survived ? "pass" : okSteps ? "info" : "untested", okSteps === false ? "Fail" : okSteps && survived ? "Pass" : okSteps ? "Restart to finish" : undefined);
  fill(c3, rows([
    ["Engine", dbInfo.engine === "opfs-sahpool" ? "SQLite (OPFS, opfs-sahpool)" : "SQLite in memory + IndexedDB copy"],
    ["SQLite", dbInfo.sqlite], ["Schema", `${dbInfo.baselineTables} Baseline tables · ${dbInfo.migrations.length} migrations`],
    ["Database size", fmtBytes(dbInfo.bytes)], ["Created", dbInfo.createdAt ? `${fmtDate(dbInfo.createdAt)} (v ${dbInfo.createdVersion})` : "—"],
    ["Survives restart", survived ? `yes (launch ${launch.launches})` : "close the app completely and open it again"],
  ]), dbInfo.fallbackReason && el("p", { class: "note" }, `OPFS not usable here: ${dbInfo.fallbackReason}`),
  steps && el("ul", { class: "steps" }, ...steps.map((s) => el("li", { class: s.ok ? "ok" : "bad" }, `${s.name}: ${s.detail} (${s.ms.toFixed(1)} ms)`))),
  el("div", { class: "actions" }, el("button", { class: "primary", onclick: async () => { renderDb(await db("selfTest")); dbInfo = await db<DbInfo>("info"); } }, "Run database test")));
}

// --- 4. Offline launch ------------------------------------------------------------------------------------------
function renderOffline() {
  const controlled = !!navigator.serviceWorker?.controller;
  const pass = (launch?.offlineLaunches ?? 0) > 0;
  c4.set(pass ? "pass" : "untested");
  fill(c4, rows([["Service worker", controlled ? "controls this page" : navigator.serviceWorker ? "installing (reload once)" : "not supported"], ["Online now", String(navigator.onLine)], ["Offline launches recorded", String(launch?.offlineLaunches ?? 0)]]),
    !pass && el("p", { class: "note" }, "Turn on Airplane Mode, close Baseline completely, and open it again. This card passes when that launch worked."));
}

// --- 5 + 6. Google ----------------------------------------------------------------------------------------------
const gStatus = el("div", { class: "status", role: "status" });
// Created once, so the periodic refresh below never wipes what you are typing.
const input = el("input", { type: "text", inputmode: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "…apps.googleusercontent.com", value: google.clientId(), "aria-label": "OAuth client ID" });
let gTimer: ReturnType<typeof setInterval> | null = null;
/**
 * Renders BOTH Google cards from the current token state. Every change of that state (connect, account switch,
 * revoke, a 401, expiry) goes through here, so the API card can never show a stale button. (pwa-poc-1 rendered only
 * card 5 after connecting, which left "Test the API" disabled.) While connected, a 1-minute timer keeps the remaining
 * time current and disables the API test when the hour is over.
 */
function renderGoogle(msg?: string) {
  const s = google.status();
  if (msg !== undefined) gStatus.textContent = msg;
  c5.set(s.connected ? (s.allScopes ? "pass" : "info") : "untested", s.connected ? (s.allScopes ? "Connected" : "Some scopes missing") : undefined);
  fill(c5, el("div", { class: "line" }, el("label", { class: "field" }, "OAuth client ID (Web application; public identifier, stays on this device)", input),
    el("button", { onclick: () => { if (google.setClientId(input.value)) renderGoogle("Client ID saved."); else renderGoogle("That is not an OAuth client ID."); } }, "Save")),
  rows([["Status", s.connected ? `connected · access for ${s.minutesLeft} more min` : "not connected"], ["Token storage", "memory only (gone when the app closes)"], ["Origin to authorize", location.origin]]),
  el("div", { class: "actions" },
    el("button", { class: "primary", onclick: async () => { gStatus.textContent = "Waiting for Google…"; const r = await google.connect(""); renderGoogle(r.ok ? `Connected for ${r.minutes} min${r.allScopes ? "" : " · not every scope was granted"}.` : r.error); } }, "Connect"),
    el("button", { onclick: async () => { const r = await google.connect("select_account"); renderGoogle(r.ok ? "Connected with the chosen account." : r.error); } }, "Use another account"),
    s.connected && el("button", { onclick: async () => { const ok = await google.revoke(); renderGoogle(ok ? "Access revoked at Google." : "Revocation failed; the token was forgotten anyway."); } }, "Revoke")),
  gStatus, el("p", { class: "note" }, "There is no refresh token in a browser-only app: when the hour is over, tap Connect again (usually one tap, no new consent)."));
  renderApi();
  if (s.connected && !gTimer) gTimer = setInterval(() => renderGoogle(), 60_000);
  if (!s.connected && gTimer) { clearInterval(gTimer); gTimer = null; }
}
let apiResult: { name: string; ok: boolean; detail: string }[] | null = null;
function renderApi() {
  const ok = apiResult?.every((r) => r.ok);
  c6.set(apiResult ? (ok ? "pass" : "fail") : "untested");
  fill(c6, apiResult ? el("ul", { class: "steps" }, ...apiResult.map((r) => el("li", { class: r.ok ? "ok" : "bad" }, `${r.name}: ${r.detail}`))) : rows([["Requests", "identity + 14 days of daily totals"]]),
    el("div", { class: "actions" }, el("button", { class: "primary", disabled: !google.status().connected, onclick: async () => { apiResult = await google.apiTest(today()); renderGoogle(); } }, "Test the API")),
    el("p", { class: "note" }, "Direct HTTPS requests from this page to health.googleapis.com. Only status codes and counts are shown; nothing is stored."));
}

// --- 7. Open Food Facts -----------------------------------------------------------------------------------------
function renderOff(state: State = "untested", lines: [string, string][] = [], code = "") {
  const input = el("input", { type: "text", inputmode: "numeric", pattern: "[0-9]*", value: code, placeholder: "e.g. 3017624010701", "aria-label": "Barcode" });
  c7.set(state);
  const run = async () => {
    const b = food.parseBarcode(input.value);
    if (!b) { renderOff("info", [["Barcode", "check the digits (EAN-13, EAN-8 or UPC)"]], input.value); return; }
    const cached = await db<{ status: string; record: { name?: string; brand?: string } | null } | null>("cachedProduct", { code: b.code });
    const r = await food.lookup(b.code);
    if (r.status === "found") {
      await db("cacheProduct", { code: b.code, record: r.product });
      renderOff("pass", [["Result", `${r.product.name}${r.product.brand ? ` · ${r.product.brand}` : ""}`], ["Source", "Open Food Facts (ODbL), saved on this device"]], b.code);
    } else if (r.status === "not_found") {
      await db("cacheProduct", { code: b.code, record: null });
      renderOff("pass", [["Result", "not in Open Food Facts (request worked)"]], b.code);
    } else if (cached?.status === "found" && cached.record) {
      renderOff("info", [["Result", `${cached.record.name ?? "?"} (saved earlier)`], ["Network", r.error === "offline" ? "offline: internet access is required for new products" : r.error]], b.code);
    } else {
      renderOff("fail", [["Network", r.error === "offline" ? "Internet access is required for products not looked up before." : r.error === "rate_limited" ? "Paused: at most 10 lookups per minute." : "Open Food Facts is not reachable."]], b.code);
    }
  };
  fill(c7, el("div", { class: "line" }, el("label", { class: "field" }, "Barcode", input), el("button", { class: "primary", onclick: run }, "Look up")),
    lines.length ? rows(lines) : rows([["Request", "barcode only · identified as a Baseline web app · no cookies"]]));
}

// --- 8. Camera --------------------------------------------------------------------------------------------------
const video = el("video", { class: "hidden", playsinline: true, muted: true, "aria-label": "Camera preview" });
let scanAbort: AbortController | null = null;
function renderScan(state: State = "untested", lines: [string, string][] = []) {
  c8.set(state);
  const photo = el("input", { type: "file", accept: "image/*", capture: "environment", class: "hidden", "aria-label": "Photo of a barcode" });
  photo.addEventListener("change", async () => {
    const f = photo.files?.[0]; if (!f) return;
    const r = await food.decodePhoto(f).catch(() => null);
    renderScan(r ? "pass" : "info", r ? [["Photo", `${r.text} (${r.kind})`]] : [["Photo", "no barcode found; try closer, sharper, straight on"]]);
    if (r) renderOff("untested", [], r.text);
  });
  fill(c8, video, rows(lines.length ? lines : [["Decoder", food.decoderKind()]]),
    el("div", { class: "actions" },
      el("button", { class: "primary", onclick: async () => {
        scanAbort?.abort(); scanAbort = new AbortController();
        video.classList.remove("hidden"); renderScan("untested", [["Camera", "on — point at a barcode"]]);
        const r = await food.scanLive(video, scanAbort.signal);
        video.classList.add("hidden");
        const tracksOff = !video.srcObject;
        if (r.result) { renderScan("pass", [["Code", `${r.result.text} (${r.result.kind})`], ["Camera", `${r.settings ?? ""} · ${tracksOff ? "switched off" : "still on!"}`]]); renderOff("untested", [], r.result.text); }
        else renderScan(r.error === "Cancelled" ? "untested" : "info", [["Camera", `${r.error ?? "stopped"} · ${tracksOff ? "switched off" : "still on!"}`]]);
      } }, "Scan with camera"),
      el("button", { onclick: () => scanAbort?.abort() }, "Stop"),
      el("button", { onclick: () => photo.click() }, "Use a photo"), photo),
    el("p", { class: "note" }, "Manual entry: type the digits in card 7. The camera stops as soon as a code is read, on Stop, or after 60 s."));
}

// --- 9. Backup and restore --------------------------------------------------------------------------------------
const bStatus = el("div", { class: "status", role: "status" });
function renderBackup(state: State = "untested", steps?: { name: string; ok: boolean }[]) {
  c9.set(state);
  const pass = el("input", { type: "password", autocomplete: "new-password", placeholder: `at least ${MIN_PASSPHRASE} characters`, "aria-label": "Backup passphrase" });
  const file = el("input", { type: "file", accept: ".baseline-backup,application/octet-stream", class: "hidden", "aria-label": "Backup file" });
  file.addEventListener("change", async () => {
    const f = file.files?.[0]; if (!f) return;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { header } = readBackupHeader(bytes);
      bStatus.textContent = `Decrypting a backup from ${new Date(header.created).toLocaleString()}…`;
      const { payload } = await decryptBackup(bytes, pass.value);
      const before = await db<Record<string, string>>("fingerprint");
      await db("importDb", { bytes: payload });
      const after = await db<Record<string, string>>("fingerprint");
      dbInfo = await db<DbInfo>("info"); renderDb(); await renderLog();
      bStatus.textContent = `Restored. ${Object.keys(after).filter((k) => after[k] !== before[k]).length} of ${Object.keys(after).length} tables differ from before the restore.`;
      renderBackup("pass");
    } catch (e) { bStatus.textContent = e instanceof BackupError || e instanceof Error ? e.message : String(e); renderBackup("fail"); }
    file.value = "";
  });
  fill(c9, el("label", { class: "field" }, "Backup passphrase (never stored; if you lose it the backup cannot be opened)", pass),
    el("div", { class: "actions" },
      el("button", { class: "primary", onclick: async () => {
        try {
          bStatus.textContent = "Encrypting…";
          const raw = await db<Uint8Array>("exportDb");
          const enc = await encryptBackup(raw, pass.value, { kind: "sqlite", meta: { app: APP_VERSION } });
          const name = `baseline-${today()}.baseline-backup`;
          const f = new File([enc as BlobPart], name, { type: "application/octet-stream" });
          if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }).catch(() => undefined); bStatus.textContent = "Choose 'Save to Files' in the share sheet."; }
          else { const a = el("a", { href: URL.createObjectURL(f), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); bStatus.textContent = `Saved ${name} (${fmtBytes(enc.length)}).`; }
        } catch (e) { bStatus.textContent = (e as Error).message; }
      } }, "Create encrypted backup"),
      el("button", { onclick: () => file.click() }, "Restore a backup"), file,
      el("button", { onclick: async () => { bStatus.textContent = "Testing (about a second per step)…"; const r = await backupSelfTest(); renderBackup(r.every((s) => s.ok) ? "pass" : "fail", r); bStatus.textContent = ""; } }, "Run automatic test")),
    steps && el("ul", { class: "steps" }, ...steps.map((s) => el("li", { class: s.ok ? "ok" : "bad" }, s.name))),
    bStatus, el("p", { class: "note" }, "AES-256-GCM with a key derived from your passphrase (PBKDF2-SHA-256, 600,000 rounds). Restoring checks the file, the passphrase and the database before replacing anything."));
}
async function backupSelfTest() {
  const steps: { name: string; ok: boolean }[] = [];
  const pass = "fictional test passphrase";
  const raw = await db<Uint8Array>("exportDb");
  const enc = await encryptBackup(raw, pass, { kind: "sqlite" });
  const expectFail = async (name: string, f: () => Promise<unknown>, code: string) => { try { await f(); steps.push({ name, ok: false }); } catch (e) { steps.push({ name, ok: e instanceof BackupError && e.code === code }); } };
  await expectFail("Wrong passphrase is refused", () => decryptBackup(enc, "another passphrase!"), "auth");
  const bad = enc.slice(); const at = bad.length - 20; bad[at] = bad[at]! ^ 1;
  await expectFail("A changed byte is detected", () => decryptBackup(bad, pass), "auth");
  await expectFail("A cut-off file is detected", () => decryptBackup(enc.slice(0, enc.length - 100), pass), "auth");
  await expectFail("A file that is not a backup is refused", () => decryptBackup(new TextEncoder().encode("hello, not a backup at all"), pass), "not_backup");
  const ok = await decryptBackup(enc, pass);
  steps.push({ name: `Decrypts to the identical database (${fmtBytes(raw.length)}, SHA-256 checked)`, ok: ok.payload.length === raw.length && ok.payload.every((b, i) => b === raw[i]) });
  return steps;
}

// --- 10. Update persistence and update diagnostics --------------------------------------------------------------
/*
 * How updates work (pwa-poc-3): the browser checks sw.js (never from the HTTP cache: updateViaCache "none") on every
 * launch, when the app becomes visible again, and on "Check for update". A new service worker downloads every file
 * of its version (with retries) and only then takes over by itself; that does not reload anything or touch the
 * database. The page notices the takeover ("controllerchange") and offers "Restart", which first closes the database.
 * pwa-poc-1/-2 waited for a tap on a banner instead, and their "Check for update" reported "No newer version" while a
 * new version was still downloading (update() resolves when installing STARTS, not when it ends).
 */
let reg: ServiceWorkerRegistration | null = null;
const hadController = !!navigator.serviceWorker?.controller;
interface InstallReport { version: string; at: number; ok: number; failed: { asset: string; error: string }[] }
const diag = { active: "—", pending: "—", remote: "—", remoteAt: 0, lastCheck: "never", install: null as InstallReport | null };
const uStatus = el("div", { class: "status", role: "status" });

/**
 * Versions are read from what the workers write into Cache Storage, NOT by messaging the workers: in testing, version
 * questions sent to the workers kept them busy and stopped a new version from taking over. Every worker since
 * pwa-poc-1 records the active version in "baseline-meta" __versions on activation; since pwa-poc-3 the install
 * report (__install) names the version that was downloaded.
 */
async function metaJson<T>(key: string): Promise<T | null> {
  try {
    const res = await (await caches.open("baseline-meta")).match(new URL(key, reg!.scope).href);
    return res ? ((await res.json()) as T) : null;
  } catch { return null; }
}
const activeVersion = async () => ((await metaJson<string[]>("__versions"))?.at(-1) ?? "").replace(/^baseline-pwa-/, "") || "—";
async function remoteVersion(): Promise<string> {
  try {
    const r = await fetch("build.json", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return `HTTP ${r.status}`;
    return String(((await r.json()) as { version?: string }).version ?? "?");
  } catch { return navigator.onLine ? "unreachable" : "offline"; }
}
async function refreshDiagnostics(withRemote = false) {
  if (!reg) return;
  diag.install = await metaJson<InstallReport>("__install");
  diag.active = reg.active ? await activeVersion() : "none";
  const p = reg.waiting ?? reg.installing;
  diag.pending = !p ? "none" : p.state === "installing" ? "downloading…" : `${diag.install && diag.install.version !== diag.active ? diag.install.version : "?"} · ${p.state}`;
  if (withRemote) { diag.remote = await remoteVersion(); diag.remoteAt = Date.now(); }
  renderUpdate();
}
/**
 * Waits until a new worker is finished: "activated" (it took over), "redundant" (it failed or was replaced), or
 * "installed" for 5 s without taking over (an older-style worker that waits for a tap).
 */
const settle = (w: ServiceWorker, ms: number) => new Promise<string>((resolve) => {
  const t = setTimeout(() => resolve(`still ${w.state} after ${ms / 1000} s`), ms);
  const check = () => {
    if (w.state === "activated" || w.state === "redundant") { clearTimeout(t); resolve(w.state); }
    else if (w.state === "installed") takeOver(w);
  };
  w.addEventListener("statechange", check);
  check();
});
/**
 * A fully downloaded (installed) worker is asked to take over. Harmless: nothing reloads and the database is not
 * touched; the new code starts after "Restart" or the next launch. The worker also asks for this itself at the end of
 * its install, but browsers may postpone that while the old worker is busy, so the page repeats it.
 */
function takeOver(w: ServiceWorker | null | undefined) {
  if (w && w.state === "installed" && navigator.serviceWorker.controller) w.postMessage({ type: "SKIP_WAITING" });
}
async function checkForUpdate() {
  if (!reg) { uStatus.textContent = "Offline support is not running."; return; }
  uStatus.textContent = "Checking…";
  const remote = await remoteVersion();
  diag.remote = remote; diag.remoteAt = Date.now();
  try { await reg.update(); } catch (e) {
    diag.lastCheck = `${new Date().toLocaleTimeString()}: failed (${(e as Error).message})`;
    uStatus.textContent = diag.lastCheck; await refreshDiagnostics(); return;
  }
  const w = reg.installing ?? reg.waiting;
  let outcome: string;
  if (w) { uStatus.textContent = "Downloading the new version (about 2 MB)…"; outcome = await settle(w, 90_000); }
  else outcome = remote === APP_VERSION ? "up to date" : "no new service worker found";
  const activeNow = await activeVersion();
  diag.lastCheck = `${new Date().toLocaleTimeString()}: ${outcome}`;
  if (remote === APP_VERSION) uStatus.textContent = "You are running the deployed version.";
  else if (activeNow === remote) uStatus.textContent = `Version ${remote} is installed. Restart Baseline to use it.`;
  else if (outcome === "redundant") uStatus.textContent = "The new version could not be installed; see the install report.";
  else uStatus.textContent = `Deployed: ${remote}. Not installed yet (${outcome}).`;
  await refreshDiagnostics();
}

function renderUpdate() {
  const r = dbInfo?.rows;
  const updated = !!dbInfo && !!launch && launch.versions.length > 1 && dbInfo.createdVersion !== APP_VERSION;
  c10.set(updated ? "pass" : "untested", updated ? "Data kept" : "Needs a 2nd version");
  const inst = diag.install;
  fill(c10, rows([
    ["Running (page code)", APP_VERSION], ["Active service worker", diag.active], ["Waiting / installing", diag.pending],
    ["Deployed on GitHub Pages", diag.remoteAt ? `${diag.remote} (checked ${new Date(diag.remoteAt).toLocaleTimeString()})` : "—"],
    ["Last check", diag.lastCheck], ["sw.js HTTP cache", reg ? `updateViaCache: ${reg.updateViaCache}` : "—"],
    ["Last install report", inst ? `${inst.version}: ${inst.ok} files cached${inst.failed.length ? `, ${inst.failed.length} failed (${inst.failed.map((f) => `${f.asset}: ${f.error}`).join("; ")})` : ""}` : "none yet (written from pwa-poc-3 on)"],
  ]), dbInfo && launch && r ? rows([
    ["Database created by", dbInfo.createdVersion ?? "—"], ["Versions used on this device", launch.versions.join(" → ")],
    ["Migrations", dbInfo.migrations.filter((m) => m.startsWith("p")).join(", ") || "—"],
    ["Your entries", `${r.weighIns} weigh-ins · ${r.diary} diary · ${r.supplementLogs} supplement · ${r.cachedProducts} products`],
  ]) : null,
  el("div", { class: "actions" }, el("button", { onclick: () => void checkForUpdate() }, "Check for update")), uStatus,
  el("p", { class: "note" }, "A new version downloads in the background and is used after a restart. Your data stays in the database; an update only adds tables (migrations)."));
}
/** A new version has taken over in the background: offer a restart (database closed first). */
async function offerRestart() {
  const v = await activeVersion();
  updateBanner.replaceChildren(el("span", {}, `Baseline ${v} is installed. Restart to use it.`), el("button", { class: "primary", onclick: async () => {
    updateBanner.textContent = "Finishing database writes…";
    await db("close").catch(() => undefined); // every earlier command has finished; nothing is written during the reload
    location.reload();
  } }, "Restart"));
  updateBanner.classList.remove("hidden");
  await refreshDiagnostics();
}
function watch(w: ServiceWorker | null) {
  w?.addEventListener("statechange", () => {
    if (w.state === "installed") takeOver(w);
    void refreshDiagnostics();
  });
}

// --- Offline logging --------------------------------------------------------------------------------------------
const logStatus = el("div", { class: "status", role: "status" });
async function renderLog() {
  const d = today();
  const [w, dia, sup] = await Promise.all([
    db<{ days: number; latest: { date: string; weightKg: number; trendKg: number } | null }>("weights"),
    db<{ entries: { id: string; meal: string; name: string; grams: number; status: string; kcal: number | null }[]; kcal: number | null; unknown: number }>("diary", { date: d }),
    db<{ name: string; state: string }>("supplementState", { date: d }),
  ]);
  const kg = el("input", { type: "number", inputmode: "decimal", step: "0.1", min: "20", max: "400", placeholder: "kg", "aria-label": "Morning weight in kg" });
  const q = el("input", { type: "search", placeholder: "Search generic foods (e.g. rijst, chicken, poulet)", "aria-label": "Search generic foods" });
  const grams = el("input", { type: "number", inputmode: "decimal", value: "100", min: "1", max: "5000", "aria-label": "Amount in grams" });
  const results = el("ul", { class: "list hidden" });
  q.addEventListener("input", async () => {
    const hits = q.value.trim() ? await db<{ id: string; name: string; kcal: number | null }[]>("search", { q: q.value }) : [];
    results.replaceChildren(...hits.map((h) => el("li", {}, el("span", {}, `${h.name} · ${h.kcal ?? "—"} kcal/100 g`), el("button", { onclick: async () => {
      const r = await db<{ ok: boolean; error?: string }>("logFood", { date: d, meal: "snacks", foodId: h.id, grams: Number(grams.value), status: "eaten", nowMs: Date.now() });
      logStatus.textContent = r.ok ? `Added ${grams.value} g ${h.name}.` : r.error ?? "";
      q.value = ""; await renderLog();
    } }, "Add"))));
    results.classList.toggle("hidden", hits.length === 0);
  });
  cLog.set(w.days > 0 && dia.entries.length > 0 && sup.state !== "planned" ? "pass" : "untested", w.days > 0 && dia.entries.length > 0 && sup.state !== "planned" ? "Logged" : "Try offline");
  fill(cLog,
    el("div", { class: "line" }, el("label", { class: "field" }, "Morning weight (today)", kg), el("button", { class: "primary", onclick: async () => {
      const r = await db<{ ok: boolean; action?: string; error?: string }>("logWeight", { date: d, kg: Number(kg.value), today: d, nowMs: Date.now(), offsetS: offsetS() });
      logStatus.textContent = r.ok ? `Weight ${r.action}.` : r.error ?? ""; await renderLog();
    } }, "Save")),
    rows([["Weigh-in days", String(w.days)], ["Latest · trend (weight-trend@2)", w.latest ? `${w.latest.weightKg} kg · ${w.latest.trendKg.toFixed(1)} kg` : "—"]]),
    el("div", { class: "line" }, el("label", { class: "field" }, "Food", q), el("label", { class: "field" }, "Grams", grams)), results,
    el("ul", { class: "list" }, ...(dia.entries.length ? dia.entries.map((e) => el("li", {}, el("span", {}, `${e.name} · ${e.grams} g · ${e.kcal ?? "—"} kcal${e.status === "planned" ? " · planned" : ""}`),
      el("span", { class: "actions" },
        el("button", { "aria-label": `Add 10 g to ${e.name}`, onclick: async () => { await db("updateEntry", { id: e.id, grams: e.grams + 10 }); await renderLog(); } }, "+10 g"),
        el("button", { "aria-label": `Delete ${e.name}`, onclick: async () => { await db("deleteEntry", { id: e.id }); await renderLog(); } }, "Delete")))) : [el("li", {}, "No food logged today.")])),
    rows([["Today", dia.kcal === null ? "—" : `${dia.kcal} kcal${dia.unknown ? ` (+${dia.unknown} unknown)` : ""}`]]),
    el("div", { class: "actions" }, el("button", { onclick: async () => {
      const r = await db<{ ok: boolean; reason?: string; added?: number; planned?: number; eaten?: number }>("applyRoutine", { date: d, today: d, nowMs: Date.now() });
      if (r.ok) logStatus.textContent = `Demo routine applied: ${r.added} foods planned.`;
      else if (r.reason === "conflict" || r.reason === "duplicate") {
        logStatus.replaceChildren(r.reason === "conflict" ? `Today already has ${(r.planned ?? 0) + (r.eaten ?? 0)} foods. ` : "This routine is already applied today. ",
          el("button", { onclick: async () => { const x = await db<{ ok: boolean; added?: number }>("applyRoutine", { date: d, today: d, nowMs: Date.now(), mode: "append", force: true }); logStatus.textContent = x.ok ? `Added ${x.added} planned foods.` : "Not applied."; await renderLog(); } }, "Add anyway"));
      } else logStatus.textContent = `Not applied (${r.reason}).`;
      await renderLog();
    } }, "Apply demo routine")),
    el("div", { class: "line" }, el("span", {}, `${sup.name}: ${sup.state}`),
      el("button", { onclick: async () => { await db("supplement", { date: d, status: "taken", nowMs: Date.now() }); await renderLog(); } }, "Taken"),
      el("button", { onclick: async () => { await db("supplement", { date: d, status: "skipped", nowMs: Date.now() }); await renderLog(); } }, "Skipped"),
      el("button", { onclick: async () => { await db("supplement", { date: d, status: null, nowMs: Date.now() }); await renderLog(); } }, "Undo")),
    logStatus);
}

// ---------------------------------------------------------------------------------------------------------------
// Start

async function start() {
  renderStandalone(); renderGoogle(); renderOff(); renderScan(); renderBackup();
  addEventListener("online", () => { renderOffline(); }); addEventListener("offline", () => { renderOffline(); });
  matchMedia("(display-mode: standalone)").addEventListener?.("change", renderStandalone);
  if ("serviceWorker" in navigator) {
    try {
      // Listen before registering, so an update found during launch is never missed.
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController) void offerRestart(); });
      reg = await navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" });
      takeOver(reg.waiting); // downloaded earlier (e.g. while the app was in the background)
      watch(reg.installing); // an install that started before this code ran
      reg.addEventListener("updatefound", () => { watch(reg!.installing); void refreshDiagnostics(); });
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void reg?.update().then(() => refreshDiagnostics()).catch(() => undefined); });
      void refreshDiagnostics(true);
    } catch (e) { showError(`Offline support could not start: ${(e as Error).message}`); }
  }
  try {
    dbInfo = await db<DbInfo>("open");
    launch = await db<LaunchInfo>("launch", { version: APP_VERSION, online: navigator.onLine, standalone: standalone(), controlled: !!navigator.serviceWorker?.controller });
  } catch (e) { showError((e as Error).message); c3.set("fail"); renderUpdate(); return; }
  renderDb(); renderOffline(); renderUpdate(); await renderStorage(); await renderLog();
}
void start();
