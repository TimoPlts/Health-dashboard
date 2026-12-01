/**
 * Browser replacement for src/server/env.ts. No secrets exist on the phone: no app password, session secret,
 * encryption key or OAuth client secret. The home time zone is the device's (or the one saved in Settings); the
 * Google client ID is a public identifier saved on the device.
 */
export interface Env {
  NODE_ENV: "development" | "production" | "test";
  APP_PASSWORD_HASH?: string; SESSION_SECRET?: string; ENCRYPTION_KEY?: string;
  APP_BASE_URL: string; PUBLIC_URL?: string; TAILNET_ALLOWED_LOGINS?: string;
  HOME_TIME_ZONE: string; DATABASE_PATH: string;
  GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; HEVY_API_KEY?: string;
  DEMO_MODE?: string; BACKFILL_DAYS: number;
}
const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };
let overrides: Partial<Env> = {};
/** Set by the worker from the database settings (time zone, client ID) and from the page (origin). */
export function setEnv(p: Partial<Env>) { overrides = { ...overrides, ...p }; }
export function env(): Env {
  return {
    NODE_ENV: "production", APP_BASE_URL: (globalThis as { location?: Location }).location?.origin ?? "http://localhost",
    HOME_TIME_ZONE: deviceZone(), DATABASE_PATH: "opfs:/baseline.db", BACKFILL_DAYS: 365, ...overrides,
  };
}
export const isDemoMode = () => false;
export function requireSecret(name: string): never { throw new Error(`${name} does not exist in the PWA (no server secrets on the phone)`); }
