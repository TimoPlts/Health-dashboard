/** `next/navigation` for client components in the app shell, backed by the app router (./router). */
import { useMemo } from "react";
import { nav, useLocationPath } from "./router";

export function useRouter() {
  return useMemo(() => ({
    push: (href: string, o?: { scroll?: boolean }) => nav.push(href, o),
    replace: (href: string, o?: { scroll?: boolean }) => nav.push(href, { ...o, replace: true }),
    refresh: () => nav.refresh(),
    back: () => nav.back(),
    forward: () => history.forward(),
    prefetch: () => undefined,
  }), []);
}
export function usePathname() { return useLocationPath().split("?")[0]!; }
export function useSearchParams() {
  const p = useLocationPath();
  return useMemo(() => new URLSearchParams(p.split("?")[1] ?? ""), [p]);
}
export function useParams() { return {}; }
export function redirect(url: string): never { nav.push(url, { replace: true }); throw new Error("redirect"); }
export function notFound(): never { throw new Error("Not found"); }
