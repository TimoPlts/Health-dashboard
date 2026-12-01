/**
 * Google sign-in on the phone (Google Identity Services token model, popup), as verified on the iPhone in the
 * feasibility tests. The access token goes straight to the database worker (which keeps it in memory only) and is
 * not kept here. No client secret exists; the OAuth client ID is a public identifier stored on this device.
 */
import { call } from "./engine";

export const SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.profile.readonly",
];
const CLIENT_KEY = "baseline.googleClientId";
/** The deployment's OAuth client ID (a public identifier from the release workflow's GOOGLE_CLIENT_ID variable), if any. */
declare const DEFAULT_GOOGLE_CLIENT_ID: string;
export const CLIENT_ID_PATTERN = /^\d{6,}-[a-z0-9]{10,}\.apps\.googleusercontent\.com$/;

interface TokenResponse { access_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string }
interface Gsi { accounts: { oauth2: {
  initTokenClient(c: { client_id: string; scope: string; prompt?: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string; message?: string }) => void }): { requestAccessToken(o?: { prompt?: string }): void };
  hasGrantedAllScopes(r: TokenResponse, ...s: string[]): boolean;
  revoke(token: string, done?: (r: { successful: boolean }) => void): void;
} } }

/** The client ID in use: one saved on this device wins; otherwise the installation's default (if the release has one). */
export const clientId = () => savedClientId() || DEFAULT_GOOGLE_CLIENT_ID;
export const savedClientId = () => { try { return localStorage.getItem(CLIENT_KEY) ?? ""; } catch { return ""; } };
export const defaultClientId = () => DEFAULT_GOOGLE_CLIENT_ID;
export function setClientId(id: string) {
  const v = id.trim();
  if (v && !CLIENT_ID_PATTERN.test(v)) return false;
  try { if (v) localStorage.setItem(CLIENT_KEY, v); else localStorage.removeItem(CLIENT_KEY); } catch { /* private mode */ }
  return true;
}

let gsi: Promise<Gsi> | null = null;
function loadGsi(): Promise<Gsi> {
  gsi ??= new Promise<Gsi>((res, rej) => {
    const g = (globalThis as { google?: Gsi }).google;
    if (g?.accounts?.oauth2) return res(g);
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = () => { const x = (globalThis as { google?: Gsi }).google; if (x?.accounts?.oauth2) res(x); else rej(new Error("Google sign-in did not load.")); };
    s.onerror = () => { gsi = null; rej(new Error("Google sign-in could not be loaded (offline?).")); };
    document.head.append(s);
  });
  return gsi;
}

export type ConnectResult = { ok: true; allScopes: boolean } | { ok: false; error: string; code: "no_client" | "offline" | "cancelled" | "failed" };

/** Must run directly from a tap: Safari only opens the sign-in window for a user gesture. */
export async function connectGoogle(prompt: "" | "consent" | "select_account" = ""): Promise<ConnectResult> {
  const id = clientId();
  if (!id) return { ok: false, code: "no_client", error: "Add your Google OAuth client ID in Settings first." };
  if (!navigator.onLine) return { ok: false, code: "offline", error: "Connecting to Google needs internet." };
  let g: Gsi;
  try { g = await loadGsi(); } catch (e) { return { ok: false, code: "offline", error: (e as Error).message }; }
  const r = await new Promise<TokenResponse | { error: string; cancelled?: boolean }>((resolve) => {
    g.accounts.oauth2.initTokenClient({
      client_id: id, scope: SCOPES.join(" "), prompt,
      callback: (t) => resolve(t),
      error_callback: (e) => resolve({ error: e.type === "popup_closed" ? "The sign-in window was closed." : e.type === "popup_failed_to_open" ? "The sign-in window could not open." : e.message || e.type, cancelled: e.type === "popup_closed" }),
    }).requestAccessToken({ prompt });
  });
  if ("access_token" in r && r.access_token) {
    const allScopes = g.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES);
    try { await call("googleToken", { accessToken: r.access_token, expiresInS: r.expires_in ?? 3600, scope: r.scope ?? "" }); }
    catch (e) { return { ok: false, code: "failed", error: (e as Error).message }; }
    return { ok: true, allScopes };
  }
  const err = r as { error?: string; error_description?: string; cancelled?: boolean };
  return { ok: false, code: err.cancelled ? "cancelled" : "failed", error: err.error_description || err.error || "No access was granted." };
}

/** Revokes the grant at Google (needs the current token, which only the worker has) and forgets it. */
export async function disconnectGoogle(): Promise<boolean> {
  const t = await call<string | null>("googleTokenForRevoke");
  await call("googleForget");
  if (!t) return false;
  try { const g = await loadGsi(); return await new Promise((res) => g.accounts.oauth2.revoke(t, (x) => res(x.successful))); } catch { return false; }
}
