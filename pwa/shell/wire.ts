/** Rebuilds a page rendered in the worker (pwa/engine/rsc.ts) into React elements with the real client components. */
import { createElement, Fragment, type ReactNode } from "react";
import type { Wire } from "../engine/rsc";
import { CLIENT_MODULES } from "./client-modules.gen";

const isWire = (v: unknown): v is Exclude<Wire, null | string | number | Wire[]> =>
  typeof v === "object" && v !== null && "$$w" in v;

function component(id: string) {
  const [file, name] = id.split("#") as [string, string];
  const mod = CLIENT_MODULES[file] as Record<string, unknown> | undefined;
  const c = mod?.[name];
  if (!c) throw new Error(`Unknown client component ${id}`);
  return c as Parameters<typeof createElement>[0];
}

function value(v: unknown): unknown {
  if (v === null || typeof v !== "object") return v;
  if (isWire(v)) return build(v);
  if (Array.isArray(v)) return v.map(value);
  if (v instanceof Date || v instanceof Map || v instanceof Set || ArrayBuffer.isView(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)]));
}

export function build(w: Wire): ReactNode {
  if (w === null || typeof w === "string" || typeof w === "number") return w;
  if (Array.isArray(w)) return w.map(build);
  if (w.$$w === "f") return createElement(Fragment, { key: w.k ?? undefined }, build(w.c));
  const props = value(w.p) as Record<string, unknown>;
  if (w.k !== null) props.key = w.k;
  const { children, ...rest } = props;
  const type = w.$$w === "h" ? w.n : w.$$w === "s" ? (Symbol.for(w.sym) as unknown as Parameters<typeof createElement>[0]) : component(w.id);
  // JSX with several children compiles to a children array: pass them as separate arguments, as JSX does, so static
  // children are not treated as a list (lists inside stay arrays and keep their keys).
  if (children === undefined) return createElement(type, rest);
  return Array.isArray(children) ? createElement(type, rest, ...(children as ReactNode[])) : createElement(type, rest, children as ReactNode);
}
