/** Browser replacement for src/server/runtime-home.ts: there is no file system. Any use is a bug and throws. */
const no = (what: string): never => { throw new Error(`${what} is not available in the PWA (no file system)`); };
export const baselineHome = (): never => no("baselineHome");
export const runtimePaths = (): never => no("runtimePaths");
export const syncedRoots = (): string[] => [];
export class UnsafePathError extends Error {}
export const realLocation = (p: string) => p;
export const assertSafeLocation = (): never => no("assertSafeLocation");
export const parseEnvFile = () => ({});
export const loadRuntimeConfig = () => ({ configFile: "", found: false, changed: false });
export const ensureSafeDir = (): never => no("ensureSafeDir");
export const SECRET_KEYS = ["APP_PASSWORD_HASH", "SESSION_SECRET", "ENCRYPTION_KEY", "GOOGLE_CLIENT_SECRET", "HEVY_API_KEY"] as const;
export const secretsInRepoEnvFiles = (): string[] => [];
