/**
 * Google Health from the browser, without a backend: Google Identity Services token model (popup), read-only scopes.
 *
 *  - No client secret exists in this flow; only the OAuth client ID (a public identifier), typed in by the owner and
 *    kept on the device. The client must be a "Web application" client with this site's origin as an authorized
 *    JavaScript origin.
 *  - The access token lives in this module's memory only: never in storage, a URL, the service-worker cache, a log or
 *    the screen. Closing the app forgets it. There is no refresh token in this model, so a new sync needs a tap.
 *  - Google's library (accounts.google.com/gsi/client) is loaded only when the owner taps Connect.
 */
export const SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.profile.readonly",
];
const BASE = "https://health.googleapis.com/v4";
const GSI = "https://accounts.google.com/gsi/client";
const CLIENT_KEY = "baseline.googleClientId";
export const CLIENT_ID_PATTERN = /^\d{6,}-[a-z0-9]{10,}\.apps\.googleusercontent\.com$/;

interface TokenResponse { access_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
interface Gsi {
  accounts: { oauth2: {
    initTokenClient(c: { client_id: string; scope: string; prompt?: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string; message?: string }) => void }): TokenClient;
    hasGrantedAllScopes(r: TokenResponse, ...s: string[]): boolean;
    revoke(token: string, done?: (r: { successful: boolean; error?: string }) => void): void;
  } };
}

let token: { value: string; expiresAt: number; allScopes: boolean } | null = null;
let gsiPromise: Promise<Gsi> | null = null;

export const clientId = () => { try { return localStorage.getItem(CLIENT_KEY) ?? ""; } catch { return ""; } };
export function setClientId(id: string) {
  const v = id.trim();
  if (v && !CLIENT_ID_PATTERN.test(v)) return false;
  try { if (v) localStorage.setItem(CLIENT_KEY, v); else localStorage.removeItem(CLIENT_KEY); } catch { /* private mode */ }
  return true;
}

function loadGsi(): Promise<Gsi> {
  gsiPromise ??= new Promise<Gsi>((res, rej) => {
    const g = (globalThis as { google?: Gsi }).google;
    if (g?.accounts?.oauth2) return res(g);
    const s = document.createElement("script");
    s.src = GSI; s.async = true;
    s.onload = () => { const x = (globalThis as { google?: Gsi }).google; if (x?.accounts?.oauth2) res(x); else rej(new Error("Google sign-in did not load.")); };
    s.onerror = () => { gsiPromise = null; rej(new Error("Google sign-in could not be loaded (offline?).")); };
    document.head.append(s);
  });
  return gsiPromise;
}

export type AuthResult = { ok: true; allScopes: boolean; minutes: number } | { ok: false; error: string };

/** Must be called directly from a tap (Safari blocks popups that are not started by a user gesture). */
export async function connect(prompt: "" | "consent" | "select_account" = ""): Promise<AuthResult> {
  const id = clientId();
  if (!id) return { ok: false, error: "Enter the OAuth client ID first." };
  let gsi: Gsi;
  try { gsi = await loadGsi(); } catch (e) { return { ok: false, error: (e as Error).message }; }
  return new Promise<AuthResult>((resolve) => {
    const client = gsi.accounts.oauth2.initTokenClient({
      client_id: id, scope: SCOPES.join(" "), prompt,
      callback: (r) => {
        if (r.error || !r.access_token) { resolve({ ok: false, error: r.error_description || r.error || "No access was granted." }); return; }
        const allScopes = gsi.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES);
        token = { value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000, allScopes };
        resolve({ ok: true, allScopes, minutes: Math.round((r.expires_in ?? 3600) / 60) });
      },
      error_callback: (e) => resolve({ ok: false, error: e.type === "popup_closed" ? "The sign-in window was closed." : e.type === "popup_failed_to_open" ? "The sign-in window could not open (popup blocked)." : e.message || e.type }),
    });
    client.requestAccessToken({ prompt });
  });
}

export const status = () => token && token.expiresAt > Date.now() ? { connected: true as const, minutesLeft: Math.max(0, Math.round((token.expiresAt - Date.now()) / 60_000)), allScopes: token.allScopes } : { connected: false as const };

export async function revoke(): Promise<boolean> {
  if (!token) return true;
  const t = token.value; token = null;
  try { const gsi = await loadGsi(); return await new Promise((res) => gsi.accounts.oauth2.revoke(t, (r) => res(r.successful))); } catch { return false; }
}
/** Forget the token without revoking (e.g. to test expiry handling). */
export const forget = () => { token = null; };

/** An authenticated request. Returns only status information to callers that display it. */
async function call(path: string, init: { method: "GET" | "POST"; body?: unknown } = { method: "GET" }) {
  if (!token || token.expiresAt <= Date.now()) { token = null; return { status: 0, json: null as unknown, error: "Not connected, or the access has expired. Tap Connect." }; }
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method: init.method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { authorization: `Bearer ${token.value}`, accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    return { status: 0, json: null, error: navigator.onLine ? "The request was blocked (network or CORS)." : "Internet access is required." };
  }
  if (res.status === 401) token = null;
  const json = res.headers.get("content-type")?.includes("json") ? await res.json().catch(() => null) : null;
  return { status: res.status, json, error: res.ok ? null : `HTTP ${res.status}` };
}

/**
 * The API test: identity (who), then 14 days of daily total calories through dailyRollUp (the same request the
 * Windows sync makes). Reports counts only, never values.
 */
export async function apiTest(today: string) {
  const out: { name: string; ok: boolean; detail: string }[] = [];
  const id = await call("/users/me/identity");
  out.push({ name: "GET users/me/identity", ok: id.status === 200, detail: id.status === 200 ? "HTTP 200 · identity received (not shown)" : (id.error ?? "failed") });
  const civil = (s: string) => { const [year, month, day] = s.split("-").map(Number); return { date: { year, month, day } }; };
  const from = new Date(Date.parse(`${today}T12:00:00Z`) - 13 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const r = await call("/users/me/dataTypes/total-calories/dataPoints:dailyRollUp", { method: "POST", body: { range: { start: civil(from), end: civil(to) }, windowSizeDays: 1, pageSize: 14 } });
  const points = (r.json as { rollupDataPoints?: unknown[] } | null)?.rollupDataPoints ?? [];
  out.push({ name: "POST dailyRollUp (14 days)", ok: r.status === 200, detail: r.status === 200 ? `HTTP 200 · ${points.length} day buckets received (values not shown)` : (r.error ?? "failed") });
  return out;
}
