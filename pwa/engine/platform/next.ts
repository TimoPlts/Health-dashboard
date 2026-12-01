/**
 * The parts of `next/server`, `next/navigation` and `next/headers` that route handlers and page loaders use, for
 * running them inside the browser's database worker.
 * - NextResponse: the response helpers of the route handlers.
 * - redirect() / notFound() in loaders become signals that the app's router handles.
 * - cookies() / headers(): there is no server session or request in the worker.
 */
export class NextResponse extends Response {
  static json(body: unknown, init?: ResponseInit) {
    const h = new Headers(init?.headers);
    h.set("content-type", "application/json");
    return new NextResponse(JSON.stringify(body), { ...init, headers: h });
  }
  static redirect(url: string | URL, status = 307) { return new NextResponse(null, { status, headers: { location: String(url) } }); }
  static next() { return new NextResponse(null, { status: 200 }); }
}
export type NextRequest = Request;

export class RedirectSignal extends Error { constructor(readonly url: string) { super(`redirect:${url}`); } }
export class NotFoundSignal extends Error { constructor() { super("not-found"); } }
export function redirect(url: string): never { throw new RedirectSignal(url); }
export function permanentRedirect(url: string): never { throw new RedirectSignal(url); }
export function notFound(): never { throw new NotFoundSignal(); }

export async function cookies() { return { get: (_n: string) => undefined, set: () => undefined, delete: () => undefined, has: () => false, getAll: () => [] }; }
export async function headers() { return new Headers(); }
