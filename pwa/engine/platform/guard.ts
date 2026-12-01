/**
 * Browser replacement for src/server/guard.ts. The route handlers run inside the app's own database worker and are
 * called only by the app itself (there is no network endpoint another origin could reach), so there is no session
 * to check. The phone's passcode / Face ID protects access to the device.
 */
export async function isAuthenticated(): Promise<boolean> { return true; }
export async function guardMutation(_req: Request): Promise<null> { return null; }
