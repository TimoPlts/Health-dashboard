/** `next/link` for the app shell: a normal link that navigates inside the app (and works with long-press, etc.). */
import { forwardRef, type AnchorHTMLAttributes, type MouseEvent } from "react";
import { nav, toBrowser } from "./router";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string | { pathname?: string; query?: Record<string, string> };
  replace?: boolean; scroll?: boolean; prefetch?: boolean | null; transitionTypes?: string[];
};
const hrefOf = (h: Props["href"]) => (typeof h === "string" ? h : `${h.pathname ?? ""}${h.query ? `?${new URLSearchParams(h.query)}` : ""}`);

const Link = forwardRef<HTMLAnchorElement, Props>(function Link({ href, replace, scroll, prefetch: _p, transitionTypes: _t, onClick, ...rest }, ref) {
  const target = hrefOf(href);
  const internal = target.startsWith("/") && !target.startsWith("//");
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || !internal || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 || rest.target === "_blank") return;
    e.preventDefault();
    nav.push(target, { replace, scroll });
  };
  return <a ref={ref} href={internal ? toBrowser(target) : target} onClick={click} {...rest} />;
});
export default Link;
