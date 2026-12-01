/**
 * Browser replacement for src/server/connections.ts (same exports).
 *
 * Google: Google Identity Services gives the app a short-lived access token (about an hour) when you tap Connect or
 * Sync. It lives only in this worker's memory: never in the database, a backup, a log or the cache. The database
 * keeps only the connection state (connected / reconnect needed / disconnected), the granted scopes and dates.
 * There is no refresh token in a browser app: when the token has expired, the next sync asks for a new one with a tap.
 *
 * Hevy: an API key you enter is stored in this device's database (browser storage, not the iPhone Keychain). It is
 * opt-in and can be removed in Settings.
 */
import { eq } from "drizzle-orm";
import type { DB } from "../../../src/server/db/client";
import { providerConnections } from "../../../src/server/db/schema";
import { OAuthError, type GoogleOAuthConfig, type TokenSet } from "../../../src/server/providers/google/oauth";

export type Provider = "google" | "hevy";

let token: { value: string; expiresAt: number } | null = null;
/** Called by the page after Google sign-in (the token never leaves this worker again). */
export function setGoogleToken(db: DB, t: { accessToken: string; expiresInS: number; scope: string }) {
  token = { value: t.accessToken, expiresAt: Date.now() + Math.max(60, t.expiresInS - 60) * 1000 };
  upsert(db, "google", { status: "connected", scopes: t.scope, lastError: null, accessExpiresAt: token.expiresAt, ...(getConnection(db, "google")?.connectedAt ? {} : { connectedAt: Date.now() }) });
}
export const googleTokenValid = () => !!token && token.expiresAt > Date.now();
export function forgetGoogleToken() { token = null; }

export function googleOAuthConfig(): GoogleOAuthConfig { throw new Error("The PWA signs in to Google with Google Identity Services, not a server OAuth flow"); }

export function getConnection(db: DB, provider: Provider) {
  return db.select().from(providerConnections).where(eq(providerConnections.provider, provider)).get();
}

function upsert(db: DB, provider: Provider, values: Partial<typeof providerConnections.$inferInsert>) {
  const now = Date.now();
  db.insert(providerConnections)
    .values({ provider, status: "connected", updatedAt: now, ...values })
    .onConflictDoUpdate({ target: providerConnections.provider, set: { ...values, updatedAt: now } })
    .run();
}

export function saveGoogleTokens(_db: DB, _tokens: TokenSet, _externalUserId?: string): never {
  throw new Error("Tokens are never stored in the PWA");
}

export function setConnectionError(db: DB, provider: Provider, status: "reauth_required" | "error", message: string) {
  upsert(db, provider, { status, lastError: message.slice(0, 500) });
}

/** The in-memory token, or "reconnect needed" (the sync engine stops cleanly and the UI asks for a tap). */
export async function getGoogleAccessToken(db: DB, _opts: { force?: boolean; now?: number } = {}): Promise<string> {
  if (token && token.expiresAt > Date.now()) return token.value;
  token = null;
  if (getConnection(db, "google")?.status === "connected") setConnectionError(db, "google", "reauth_required", "Google access has expired. Tap Sync to reconnect.");
  throw new OAuthError("invalid_grant", "Google access has expired. Tap Sync to reconnect.");
}

export function saveHevyApiKey(db: DB, apiKey: string, externalUserId?: string) {
  upsert(db, "hevy", { status: "connected", encApiKey: `device:${apiKey}`, externalUserId: externalUserId ?? null, connectedAt: Date.now(), lastError: null });
}

export function getHevyApiKey(db: DB): string | undefined {
  const conn = getConnection(db, "hevy");
  if (conn?.encApiKey?.startsWith("device:") && conn.status !== "disconnected") return conn.encApiKey.slice("device:".length);
  return undefined; // a key copied from Windows is encrypted with the PC's key and is not usable here
}

export function disconnect(db: DB, provider: Provider) {
  if (provider === "google") token = null;
  upsert(db, provider, { status: "disconnected", encAccessToken: null, encRefreshToken: null, encApiKey: null, accessExpiresAt: null, lastError: null });
}

/** Revocation at Google happens on the page (Google Identity Services); here the state is cleared. */
export async function disconnectProvider(db: DB, provider: Provider): Promise<{ revoked: boolean }> {
  disconnect(db, provider);
  return { revoked: false };
}
