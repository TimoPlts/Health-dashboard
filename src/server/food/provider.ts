import { isDemoMode } from "../env";
import { getSettings } from "../settings";
import type { DB } from "../db/client";
import { createOffProvider, userAgent, type FoodProvider } from "./off-client";
import { demoFoodProvider } from "./demo-provider";
import pkg from "../../../package.json";

export const APP_VERSION: string = pkg.version;

const g = globalThis as unknown as { __offProvider?: { key: string; p: FoodProvider } };

/**
 * The external product provider for this process. Demo mode and tests never reach the network: they use a fixture
 * provider with fictional products. One instance per contact setting, so the rate limiter is shared by all requests.
 */
export function foodProvider(db: DB): FoodProvider {
  if (isDemoMode()) return demoFoodProvider;
  const contact = getSettings(db).nutrition.offContact;
  const key = contact ?? "";
  if (!g.__offProvider || g.__offProvider.key !== key) g.__offProvider = { key, p: createOffProvider({ version: APP_VERSION, contact }) };
  return g.__offProvider.p;
}

export const providerUserAgent = (db: DB) => userAgent(APP_VERSION, getSettings(db).nutrition.offContact);
