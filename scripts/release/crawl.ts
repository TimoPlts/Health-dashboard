import type { PerfServer } from "../perf/server";

/** Every internal page reachable by links from Today (logged in). */
export async function crawl(s: PerfServer, cookie: string, limit = 400) {
  const paths = new Set<string>(["/"]), queue = ["/"], status = new Map<string, number>();
  while (queue.length && status.size < limit) {
    const p = queue.shift()!;
    const r = await fetch(s.base + p, { headers: { cookie }, redirect: "manual" });
    status.set(p, r.status);
    if (r.status !== 200) continue;
    const html = await r.text();
    if (/Application error|Internal Server Error/.test(html)) status.set(p, 599);
    for (const m of html.matchAll(/href="(\/[^"#]*)"/g)) {
      const u = m[1]!.replace(/&amp;/g, "&");
      const path = u.split("?")[0]!;
      if (/^\/(api|_next|login)|\.\w{2,5}$/.test(path) || path === "/logout") continue;
      if (!paths.has(path)) { paths.add(path); queue.push(u); } // one URL per path keeps the crawl bounded
    }
  }
  return status;
}

