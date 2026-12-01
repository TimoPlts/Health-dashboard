/**
 * Release smoke test of the PRODUCTION build (`npm run build` first). Runs `next start` on a copy of the FICTIONAL
 * demo database and on an empty database, in isolated temporary homes with throwaway secrets, scheduler off and all
 * outbound connections refused. Checks: security headers and no-store caching, the tailnet gate, the login gate on
 * every page and API, login, every page reachable from Today (crawled), same-origin checks, logout revocation, and
 * the login brake across a restart.   npm run db:seed-demo && npx tsx scripts/release/smoke.ts
 */
import { startPerfServer, type PerfServer } from "../perf/server";
import { crawl } from "./crawl";

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) pass++; else { fail++; console.log(`  FAIL ${name}${detail ? `: ${detail}` : ""}`); }
};
const get = (s: PerfServer, p: string, headers: Record<string, string> = {}) => fetch(s.base + p, { headers, redirect: "manual" });
const post = (s: PerfServer, p: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(s.base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), redirect: "manual" });

const DEMO = process.argv[2] ?? "data/demo.db";
const PAGES = ["/", "/health", "/sleep", "/monitor", "/training", "/training/plan", "/cardio", "/nutrition", "/nutrition/foods", "/nutrition/trends", "/nutrition/routines", "/nutrition/supplements",
  "/progress", "/weight", "/weight/history", "/calendar", "/trends", "/reports", "/goals", "/journal", "/body", "/timeline", "/settings", "/metric/hrv"];
const APIS = ["/api/sync", "/api/data/daily-summary"]; // the GET endpoints
const POSTS = ["/api/settings", "/api/weight", "/api/food/search", "/api/food/diary", "/api/food/routines", "/api/supplements", "/api/data/export", "/api/data/backup", "/api/data/delete-all", "/api/sync", "/api/journal/entry"];

// ---------- demo database ----------
const s = await startPerfServer(DEMO, 3240, { keepHome: true });
let home = s.home, password = s.password;
try {
  console.log("demo database");
  const h = await get(s, "/login");
  check("login page 200", h.status === 200);
  const csp = h.headers.get("content-security-policy") ?? "";
  for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "connect-src 'self'"]) check(`CSP has ${d}`, csp.includes(d), csp);
  check("CSP has no unsafe-eval in production", !csp.includes("unsafe-eval"));
  check("nosniff", h.headers.get("x-content-type-options") === "nosniff");
  check("X-Frame-Options DENY", h.headers.get("x-frame-options") === "DENY");
  check("Referrer-Policy no-referrer", h.headers.get("referrer-policy") === "no-referrer");
  check("COOP same-origin", h.headers.get("cross-origin-opener-policy") === "same-origin");
  check("Permissions-Policy camera self only", (h.headers.get("permissions-policy") ?? "").includes("camera=(self)"));
  check("no-store on pages", (h.headers.get("cache-control") ?? "").includes("no-store"));
  check("/api/health public", (await get(s, "/api/health")).status === 200);

  // tailnet gate (fails closed)
  check("Funnel request refused", (await get(s, "/login", { "tailscale-funnel-request": "1" })).status === 403);
  check("proxied without identity refused", (await get(s, "/login", { "x-forwarded-for": "100.64.0.7" })).status === 403);
  check("forwarded foreign host refused", (await get(s, "/login", { "x-forwarded-host": "baseline.example" })).status === 403);
  check("proxied with tailnet identity passes the gate", (await get(s, "/login", { "x-forwarded-for": "100.64.0.7", "tailscale-user-login": "owner@example.invalid" })).status === 200);

  // login gate
  for (const p of PAGES) { const r = await get(s, p); check(`unauthenticated ${p} → /login`, r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes("/login"), String(r.status)); }
  for (const a of APIS) check(`unauthenticated ${a} → 401`, (await get(s, a)).status === 401);
  for (const a of POSTS) check(`unauthenticated POST ${a} → 401`, (await post(s, a, {}, { origin: s.base })).status === 401);
  check("forged cookie → 401", (await get(s, "/api/sync", { cookie: "hs_session=forged.value" })).status === 401);

  // login
  const bad = new FormData(); bad.set("password", "wrong-password");
  check("wrong password rejected", (await fetch(`${s.base}/api/auth/login`, { method: "POST", body: bad, headers: { origin: s.base }, redirect: "manual" })).status === 401);
  const good = new FormData(); good.set("password", password);
  const lr = await fetch(`${s.base}/api/auth/login`, { method: "POST", body: good, headers: { origin: s.base }, redirect: "manual" });
  const setCookie = lr.headers.getSetCookie().join("; ");
  check("login ok", lr.ok);
  check("session cookie HttpOnly", /httponly/i.test(setCookie)); check("session cookie SameSite=Lax", /samesite=lax/i.test(setCookie));
  const cookie = lr.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

  // every page
  for (const p of PAGES) { const r = await get(s, p, { cookie }); check(`page ${p} 200`, r.status === 200, String(r.status)); }
  const crawled = await crawl(s, cookie);
  const broken = [...crawled].filter(([, st]) => st !== 200);
  console.log(`  crawled ${crawled.size} pages`);
  check(`crawl from Today: ${crawled.size} pages all 200`, broken.length === 0, JSON.stringify(broken));
  for (const a of APIS) { const st = (await get(s, a, { cookie })).status; check(`API GET ${a} answers when logged in`, st === 200 || st === 400, String(st)); }

  // same-origin (CSRF)
  check("cross-origin POST rejected", (await post(s, "/api/weight", { mode: "morning", date: "2999-01-01", kg: 80 }, { cookie, origin: "https://attacker.example" })).status === 403);
  check("same-origin POST validated (future date → 400)", (await post(s, "/api/weight", { mode: "morning", date: "2999-01-01", kg: 80 }, { cookie, origin: s.base })).status === 400);
  check("cross-origin logout rejected", (await post(s, "/api/auth/logout", {}, { cookie, origin: "https://attacker.example" })).status === 403);

  // logout revokes the session server-side
  check("logout ok", (await post(s, "/api/auth/logout", {}, { cookie, origin: s.base })).ok);
  check("revoked cookie → API 401", (await get(s, "/api/sync", { cookie })).status === 401);
  check("revoked cookie → page redirects", (await get(s, "/", { cookie })).status === 307);

  // login brake: 10 failures lock the login, also for the right password
  for (let i = 0; i < 10; i++) await fetch(`${s.base}/api/auth/login`, { method: "POST", body: bad, headers: { origin: s.base } });
  const locked = new FormData(); locked.set("password", password);
  check("login brake engages (429)", (await fetch(`${s.base}/api/auth/login`, { method: "POST", body: locked, headers: { origin: s.base } })).status === 429);
} finally { await s.stop(); }

// the brake survives a restart
const s2 = await startPerfServer(null, 3241, { reuse: { home, password } });
try {
  const f = new FormData(); f.set("password", password);
  check("login brake persists across a restart", (await fetch(`${s2.base}/api/auth/login`, { method: "POST", body: f, headers: { origin: s2.base } })).status === 429);
} finally { await s2.stop(); }

// ---------- empty database ----------
const e = await startPerfServer(null, 3242);
try {
  console.log("empty database");
  const cookie = await e.login();
  for (const p of PAGES.filter((x) => x !== "/metric/hrv").concat("/metric/hrv")) { const r = await get(e, p, { cookie }); check(`empty: page ${p} 200`, r.status === 200, String(r.status)); }
  const crawled = await crawl(e, cookie);
  const broken = [...crawled].filter(([, st]) => st !== 200);
  console.log(`  crawled ${crawled.size} pages`);
  check(`empty: crawl ${crawled.size} pages all 200`, broken.length === 0, JSON.stringify(broken));
  const html = await (await get(e, "/health", { cookie })).text();
  check("empty: Health does not claim values are normal", !/All \d+ within your normal/.test(html));
} finally { await e.stop(); }

console.log(`smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
