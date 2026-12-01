/**
 * Service worker: the offline application shell. Rules (docs/PWA_FEASIBILITY.md §Offline):
 *  - Precaches exactly the files of this build (app code, styles, icons, the SQLite WASM file and the bundled public
 *    generic food data) into a cache named after the build version.
 *  - Answers only same-origin GET requests for those files. Every other request (Google sign-in, Google Health API,
 *    Open Food Facts) is not intercepted at all, so OAuth responses and authenticated health data never enter a cache.
 *  - A new version installs in the background and WAITS. The page asks the user, lets the database finish and close,
 *    and only then tells the waiting worker to take over. The previous version's cache is kept until the next update,
 *    so a page still running the old code can load its remaining files.
 */
declare const APP_VERSION: string;
declare const ASSETS: string[];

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
const PREFIX = "baseline-pwa-";
const CACHE = PREFIX + APP_VERSION;
const scope = () => new URL(sw.registration.scope);
const url = (p: string) => new URL(p, scope()).href;

sw.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(url(a), { cache: "reload" })))));
});

sw.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    // Keep this version and the one before it; remove older ones. The order of versions lives in its own cache.
    const meta = await caches.open("baseline-meta");
    const order = JSON.parse((await (await meta.match(url("__versions")))?.text()) ?? "[]") as string[];
    const previous = order.filter((k) => k !== CACHE).at(-1);
    const stale = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE && k !== previous);
    await Promise.all(stale.map((k) => caches.delete(k)));
    await meta.put(url("__versions"), new Response(JSON.stringify([...order.filter((k) => k !== CACHE), CACHE].slice(-5))));
    await sw.clients.claim();
  })());
});

sw.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (u.origin !== sw.location.origin || !u.href.startsWith(scope().href)) return; // never touch other origins
  e.respondWith((async () => {
    // Navigations get the app shell (single page). Everything else: this version's cache, then older versions, then network.
    const key = req.mode === "navigate" ? url("index.html") : u.href.split("#")[0]!.split("?")[0]!;
    const hit = (await (await caches.open(CACHE)).match(key)) ?? (await caches.match(key));
    return hit ?? fetch(req);
  })());
});

sw.addEventListener("message", (e) => {
  if (e.data?.type === "SKIP_WAITING") void sw.skipWaiting();
  if (e.data?.type === "VERSION") (e.source as MessagePort | null)?.postMessage({ type: "VERSION", version: APP_VERSION });
});
