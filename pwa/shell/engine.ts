/**
 * The page's side of the engine: messages to and from the database worker, and the hook that sends the app's own
 * API calls ("/api/...", exactly as the components make them on Windows) to the route handlers in the worker.
 * Every other request (Google, Open Food Facts, the app's static files) goes to the network as usual.
 */
declare const WORKER_URL: string;

const worker = new Worker(new URL(WORKER_URL, document.baseURI), { type: "module" });
let seq = 0;
const waiting = new Map<number, { res: (v: unknown) => void; rej: (e: Error) => void }>();
/** Sync progress lines from the worker (no health values). */
export const syncProgress = new EventTarget();
worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string; code?: string | null; type?: string; line?: string }>) => {
  if (e.data.type === "sync-progress") { syncProgress.dispatchEvent(new CustomEvent("line", { detail: e.data.line })); return; }
  const w = waiting.get(e.data.id); if (!w) return; waiting.delete(e.data.id);
  if (e.data.ok) w.res(e.data.result); else w.rej(Object.assign(new Error(e.data.error), { code: e.data.code ?? null }));
};
let dead: Error | null = null;
worker.onerror = (e) => {
  dead = new Error(`The database engine stopped: ${e.message}`);
  for (const w of waiting.values()) w.rej(dead);
  waiting.clear();
};

export function call<T = unknown>(cmd: string, args?: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  if (dead) return Promise.reject(dead); // never wait for an engine that has stopped
  const id = ++seq;
  return new Promise<T>((res, rej) => { waiting.set(id, { res: res as (v: unknown) => void, rej }); worker.postMessage({ id, cmd, args }, transfer); });
}

// For diagnostics and the automated tests. It gives no extra power: any script on this origin could talk to the
// worker anyway, which is why the Content-Security-Policy allows no script but the app's own (and Google's sign-in).
Object.defineProperty(window, "__baselineEngine", { value: call, enumerable: false });

const nativeFetch = window.fetch.bind(window);

// Product photos for <img> tags: the service worker asks here (see pwa/src/sw.ts), the database worker answers.
navigator.serviceWorker?.addEventListener("message", (e: MessageEvent<{ type?: string; path?: string }>) => {
  if (e.data?.type !== "BASELINE_IMAGE" || !e.ports[0] || !/^\/api\/food\/image\/[0-9a-f]{32}$/.test(e.data.path ?? "")) return;
  const port = e.ports[0];
  void call<{ status: number; headers: [string, string][]; body: ArrayBuffer }>("api", { url: e.data.path, method: "GET", headers: [], body: null })
    .then((r) => port.postMessage({ status: r.status, type: new Headers(r.headers).get("content-type") ?? "", body: r.body }, [r.body]))
    .catch(() => port.postMessage({ status: 404, type: "", body: null }));
});
/** Same-origin "/api/..." requests are answered by the worker's route handlers; nothing else is touched. */
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : null;
  const url = new URL(req ? req.url : String(input), location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return nativeFetch(input, init);
  const method = (init?.method ?? req?.method ?? "GET").toUpperCase();
  const headers = [...new Headers(init?.headers ?? req?.headers).entries()];
  const body = init?.body !== undefined && init.body !== null ? await new Response(init.body).arrayBuffer() : req && !/^(GET|HEAD)$/.test(method) ? await req.arrayBuffer() : null;
  const r = await call<{ status: number; headers: [string, string][]; body: ArrayBuffer | string }>("api", { url: url.pathname + url.search, method, headers, body }, body ? [body] : []);
  return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: r.headers });
};
