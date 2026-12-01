/**
 * Server-component rendering in the browser's database worker (a minimal subset of React Server Components).
 *
 * Baseline's pages (src/app/**​/page.tsx) are Server Components: they read the database synchronously and return JSX
 * whose client components (charts, sheets, buttons: modules marked "use client") receive only serialisable props:
 * Next.js already enforces that. Here the page runs unchanged in the worker. Server components are called, and
 * the tree is reduced to host elements, client-component references (`{ $$client: "src/ui/x.tsx#Name" }`, set
 * up by the build) and plain data. The page rebuilds it with the real client components (pwa/shell/wire.ts).
 * Functions are never sent: a function in a client component's props is an error, exactly as in Next.js.
 */
import { Fragment, Suspense, isValidElement, type ReactElement } from "react";

export type Wire =
  | null | string | number
  | Wire[]
  | { $$w: "h"; n: string; k: string | null; p: Record<string, unknown> }
  | { $$w: "c"; id: string; k: string | null; p: Record<string, unknown> }
  | { $$w: "f"; k: string | null; c: Wire }
  /** React built-ins represented by a symbol (ViewTransition, Activity, StrictMode, Profiler): passed through. */
  | { $$w: "s"; sym: string; k: string | null; p: Record<string, unknown> };

type ClientRef = { $$client: string };
const isClientRef = (t: unknown): t is ClientRef => typeof t === "object" && t !== null && "$$client" in t;

/** Values inside props: elements anywhere (e.g. `trailing={<X/>}`, arrays of options with JSX labels) are rendered. */
async function value(v: unknown, path: string): Promise<unknown> {
  if (v === null || v === undefined || typeof v !== "object" && typeof v !== "function") return v;
  if (typeof v === "function") throw new Error(`A function cannot be passed to a client component (${path})`);
  if (isValidElement(v)) return render(v, path);
  if (Array.isArray(v)) return Promise.all(v.map((x, i) => value(x, `${path}[${i}]`)));
  if (v instanceof Date || v instanceof Map || v instanceof Set || ArrayBuffer.isView(v)) return v;
  if (v instanceof Promise) return value(await v, path);
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) out[k] = await value(x, `${path}.${k}`);
  return out;
}

async function props(p: Record<string, unknown>, path: string) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === "ref") continue;
    out[k] = await value(v, `${path}.${k}`);
  }
  return out;
}

export async function render(node: unknown, path = "page"): Promise<Wire> {
  if (node === null || node === undefined || typeof node === "boolean") return null;
  if (typeof node === "string" || typeof node === "number") return node;
  if (typeof node === "bigint") return Number(node);
  if (Array.isArray(node)) return Promise.all(node.map((n, i) => render(n, `${path}[${i}]`)));
  if (node instanceof Promise) return render(await node, path);
  if (typeof (node as Iterable<unknown>)?.[Symbol.iterator] === "function") return render([...(node as Iterable<unknown>)], path);
  if (!isValidElement(node)) throw new Error(`Cannot render ${Object.prototype.toString.call(node)} at ${path}`);
  const el = node as ReactElement<Record<string, unknown>>;
  const { type } = el;
  const key = el.key;
  if (typeof type === "string") return { $$w: "h", n: type, k: key, p: await props(el.props, `${path}>${type}`) };
  if (type === Fragment || type === Suspense) return { $$w: "f", k: key, c: await render(el.props.children, path) };
  if (typeof type === "symbol") {
    const sym = Symbol.keyFor(type);
    if (!sym) throw new Error(`Unsupported element type ${String(type)} at ${path}`);
    return { $$w: "s", sym, k: key, p: await props(el.props, `${path}>${sym}`) };
  }
  if (isClientRef(type)) return { $$w: "c", id: type.$$client, k: key, p: await props(el.props, `${path}>${type.$$client}`) };
  // React's wrapper types: forwardRef and memo render their inner component; context providers and other
  // wrappers pass their children through (server components cannot read context, so nothing is lost).
  const tag = (type as { $$typeof?: symbol } | null)?.$$typeof;
  if (tag === Symbol.for("react.forward_ref")) return render((type as unknown as { render: (p: unknown, r: null) => unknown }).render(el.props, null), path);
  if (tag === Symbol.for("react.memo")) return render({ ...el, type: (type as unknown as { type: unknown }).type } as ReactElement, path);
  if (tag === Symbol.for("react.context") || tag === Symbol.for("react.provider") || tag === Symbol.for("react.consumer")) return { $$w: "f", k: key, c: await render(el.props.children, path) };
  if (typeof type === "function") {
    // A server component: a plain (possibly async) function of its props.
    const name = (type as { displayName?: string; name?: string }).displayName ?? type.name ?? "Component";
    return render(await (type as (p: unknown) => unknown)(el.props), `${path}>${name}`);
  }
  throw new Error(`Unsupported element type at ${path}`);
}
