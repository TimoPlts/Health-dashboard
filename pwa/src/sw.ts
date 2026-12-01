/**
 * Service worker: the offline application shell. Rules (docs/PWA_FEASIBILITY.md §Offline):
 *  - Precaches exactly the files of this build (app code, styles, icons, the SQLite WASM file and the bundled public
 *    generic food data) into a cache named after the build version.
 *  - Answers only same-origin GET requests for those files. Every other request (Google sign-in, Google Health API,
 *    Open Food Facts) is not intercepted at all, so OAuth responses and authenticated health data never enter a cache.
 *  - A new version downloads every file (each up to 3 attempts) and writes an install report (cache "baseline-meta",
 *    key __install) that the page shows. Only when EVERY file is cached does it take over (skipWaiting), so offline
 *    use never depends on a half-downloaded version. Taking over reloads nothing and does not touch the database: a
 *    page that is open keeps running its code (its files stay in the previous version's cache); the new code starts
 *    at the next launch, or when the page offers "Restart" (after closing the database).
 *  - Since pwa-poc-3. pwa-poc-1/-2 waited for a tap in the page instead, which their update check could miss.
 */
declare const APP_VERSION: string;
declare const ASSETS: string[];
// Cache names: the full app (pwa/build-app.ts) defines its own, because it shares the origin with the feasibility app.
declare const CACHE_PREFIX: string;
declare const META_CACHE: string;

interface ExtendableEvent extends Event { waitUntil(p: Promise<unknown>): void }
interface FetchEvent extends ExtendableEvent { request: Request; respondWith(r: Promise<Response> | Response): void }
interface SW {
  registration: { scope: string };
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(t: "install" | "activate", f: (e: ExtendableEvent) => void): void;
  addEventListener(t: "fetch", f: (e: FetchEvent) => void): void;
  addEventListener(t: "message", f: (e: MessageEvent) => void): void;
}
const sw = self as unknown as SW;
const PREFIX = typeof CACHE_PREFIX !== "undefined" ? CACHE_PREFIX : "baseline-pwa-";
const META = typeof META_CACHE !== "undefined" ? META_CACHE : "baseline-meta";
const CACHE = PREFIX + APP_VERSION;
const scope = () => new URL(sw.registration.scope);
const url = (p: string) => new URL(p, scope()).href;

interface Report { version: string; at: number; ok: number; failed: { asset: string; error: string }[] }
async function precache(): Promise<Report> {
  const cache = await caches.open(CACHE);
  const failed: Report["failed"] = [];
  for (const a of ASSETS) {
    let error = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(new Request(url(a), { cache: "reload" }), { signal: AbortSignal.timeout(60_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await cache.put(url(a), res);
        error = "";
        break;
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
    if (error) failed.push({ asset: a, error });
  }
  const report: Report = { version: APP_VERSION, at: Date.now(), ok: ASSETS.length - failed.length, failed };
  await (await caches.open(META)).put(url("__install"), new Response(JSON.stringify(report)));
  return report;
}

sw.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const r = await precache();
    // Incomplete: fail the install (the current version stays active and offline-capable); the next check retries.
    if (r.failed.length) throw new Error(`${r.failed.length} files could not be downloaded`);
    await sw.skipWaiting();
  })());
});

sw.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    // Keep this version and the one before it; remove older ones. The order of versions lives in its own cache.
    const meta = await caches.open(META);
    const order = JSON.parse((await (await meta.match(url("__versions")))?.text()) ?? "[]") as string[];
    const previous = order.filter((k) => k !== CACHE).at(-1);
    const stale = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE && k !== previous);
    await Promise.all(stale.map((k) => caches.delete(k)));
    await meta.put(url("__versions"), new Response(JSON.stringify([...order.filter((k) => k !== CACHE), CACHE].slice(-5))));
    await sw.clients.claim();
  })());
});

/**
 * Product photos are stored in the app's database (like on Windows) and shown as /api/food/image/<id>. An <img>
 * request reaches the service worker, not the app, so it asks the open app page, which reads the database. With no
 * open page (or after 5 s) the answer is a plain 404; nothing else is ever routed this way.
 */
async function imageFromApp(clientId: string, path: string): Promise<Response> {
  const all = sw.clients as unknown as { get(id: string): Promise<{ postMessage(m: unknown, t: Transferable[]): void } | undefined>; matchAll(o: { type: string }): Promise<{ postMessage(m: unknown, t: Transferable[]): void }[]> };
  const client = (clientId && (await all.get(clientId))) || (await all.matchAll({ type: "window" }))[0];
  if (!client) return new Response(null, { status: 404 });
  const ch = new MessageChannel();
  const answer = new Promise<Response>((resolve) => {
    const t = setTimeout(() => resolve(new Response(null, { status: 404 })), 5000);
    ch.port1.onmessage = (m: MessageEvent<{ status: number; type: string; body: ArrayBuffer | null }>) => {
      clearTimeout(t);
      resolve(new Response(m.data.body, { status: m.data.status, headers: { "content-type": m.data.type || "application/octet-stream", "cache-control": "private, max-age=86400" } }));
    };
  });
  client.postMessage({ type: "BASELINE_IMAGE", path }, [ch.port2]);
  return answer;
}

sw.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.origin === sw.location.origin && /^\/api\/food\/image\/[0-9a-f]{32}$/.test(u.pathname)) {
    e.respondWith(imageFromApp((e as unknown as { clientId: string }).clientId, u.pathname));
    return;
  }
  if (u.origin !== sw.location.origin || !u.href.startsWith(scope().href)) return; // never touch other origins
  e.respondWith((async () => {
    // Navigations get the app shell (single page). Everything else: this version's cache, then older versions, then network.
    const key = req.mode === "navigate" ? url("index.html") : u.href.split("#")[0]!.split("?")[0]!;
    const hit = (await (await caches.open(CACHE)).match(key)) ?? (await caches.match(key));
    // Never leave a request hanging: an unfinished fetch keeps this worker busy, and a busy worker blocks the next
    // version from taking over (seen in testing with an offline request that never settled).
    return hit ?? fetch(req, { signal: AbortSignal.timeout(15_000) });
  })());
});

sw.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") void sw.skipWaiting(); // pages of pwa-poc-1/-2 still send this
  if (e.data?.type === "VERSION") (e.source as MessagePort | null)?.postMessage({ type: "VERSION", version: APP_VERSION });
});
