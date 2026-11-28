import { OFF_FIELDS, normaliseOff, normaliseOffSearch, type ExternalProduct, type OffSearchHit } from "@/lib/nutrition/off";

/**
 * Open Food Facts client. Only a barcode or the search words you typed are sent: no account, no personal data, no
 * cookies. Limits are kept below OFF's published per-IP limits (15 product reads and 10 searches per minute):
 * at most 10 product reads and 6 searches per rolling minute from this server. Each request times out after 8 s and is
 * not retried automatically (you can retry), so a provider outage never blocks a page.
 */
export type ProviderError = "offline" | "rate_limited" | "unavailable";
export type LookupResult = { status: "found"; product: ExternalProduct } | { status: "not_found" } | { status: "error"; error: ProviderError };
export type SearchResult = { status: "ok"; hits: OffSearchHit[] } | { status: "error"; error: ProviderError };

export interface FoodProvider {
  name: string;
  lookup(code: string): Promise<LookupResult>;
  search(query: string, scope: "belgium" | "world"): Promise<SearchResult>;
}

export const OFF_BASE = "https://world.openfoodfacts.org";
export const OFF_SEARCH = "https://search.openfoodfacts.org/search";
export const TIMEOUT_MS = 8_000;
export const PRODUCT_PER_MIN = 10;
export const SEARCH_PER_MIN = 6;

/** Rolling-window limiter (refuses instead of queueing: a scan should fail fast, not wait a minute). */
export function rollingLimiter(perMinute: number, now = () => Date.now()) {
  const hits: number[] = [];
  return () => {
    const t = now();
    while (hits.length && hits[0]! <= t - 60_000) hits.shift();
    if (hits.length >= perMinute) return false;
    hits.push(t);
    return true;
  };
}

export function userAgent(version: string, contact: string | null) {
  return `Baseline/${version} (self-hosted personal app${contact ? `; ${contact}` : ""})`;
}

export function createOffProvider(opts: { version: string; contact?: string | null; fetchImpl?: typeof fetch; now?: () => number; base?: string; searchUrl?: string }): FoodProvider {
  const f = opts.fetchImpl ?? fetch;
  const productLimit = rollingLimiter(PRODUCT_PER_MIN, opts.now);
  const searchLimit = rollingLimiter(SEARCH_PER_MIN, opts.now);
  const headers = { "user-agent": userAgent(opts.version, opts.contact ?? null), accept: "application/json" };
  const base = opts.base ?? OFF_BASE;

  async function getJson(url: string): Promise<{ ok: true; json: unknown; status: number } | { ok: false; error: ProviderError }> {
    let res: Response;
    try {
      res = await f(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error", cache: "no-store" });
    } catch {
      return { ok: false, error: "offline" };
    }
    if (res.status === 429) return { ok: false, error: "rate_limited" };
    // OFF answers 404 with a JSON body {status: 0} for unknown products.
    if (res.status !== 200 && res.status !== 404) { await res.body?.cancel().catch(() => {}); return { ok: false, error: "unavailable" }; }
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > 2_000_000) { await res.body?.cancel().catch(() => {}); return { ok: false, error: "unavailable" }; }
    try {
      const text = await res.text();
      if (text.length > 2_000_000) return { ok: false, error: "unavailable" };
      return { ok: true, json: JSON.parse(text), status: res.status };
    } catch {
      return { ok: false, error: "unavailable" };
    }
  }

  return {
    name: "off",
    async lookup(code) {
      if (!/^\d{8,14}$/.test(code)) return { status: "not_found" };
      if (!productLimit()) return { status: "error", error: "rate_limited" };
      const r = await getJson(`${base}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
      if (!r.ok) return { status: "error", error: r.error };
      const n = normaliseOff(r.json, code);
      if (n.ok) return { status: "found", product: n.product };
      return n.reason === "not_found" ? { status: "not_found" } : { status: "error", error: "unavailable" };
    },
    async search(query, scope) {
      const q = query.replace(/["\\:()[\]{}^~*?!|&+\-/]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
      if (q.length < 2) return { status: "ok", hits: [] };
      if (!searchLimit()) return { status: "error", error: "rate_limited" };
      const full = scope === "belgium" ? `${q} countries:"en:belgium"` : q;
      const url = `${opts.searchUrl ?? OFF_SEARCH}?q=${encodeURIComponent(full)}&page_size=20&langs=nl,fr,en&fields=code,product_name,brands,quantity`;
      const r = await getJson(url);
      if (!r.ok) return { status: "error", error: r.error };
      return { status: "ok", hits: normaliseOffSearch(r.json) };
    },
  };
}
