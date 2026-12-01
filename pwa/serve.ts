/**
 * Local static server that behaves like GitHub Pages for the PWA tests: files only, under /Health-dashboard/,
 * "Cache-Control: max-age=600" like Pages, no special headers (no COOP/COEP, no CSP header: the page's <meta> applies).
 * Test-only: POST /__serve?dir=<name> switches between two builds (pwa/dist-a, pwa/dist-b) to test app updates.
 *   npx tsx pwa/serve.ts [--port 3300] [--dir pwa/dist]
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(arg("port", "3300"));
const BASE = "/Health-dashboard/";
let dir = path.resolve(ROOT, arg("dir", "pwa/dist"));
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".wasm": "application/wasm", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8",
};

createServer((req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  if (req.method === "POST" && u.pathname === "/__serve") {
    const name = u.searchParams.get("dir") ?? "";
    if (!/^dist(-[a-z]+)*$/.test(name)) { res.writeHead(400).end(); return; }
    dir = path.resolve(ROOT, "pwa", name); res.writeHead(204).end(); return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
  if (u.pathname === "/" ) { res.writeHead(302, { location: BASE }).end(); return; }
  if (!u.pathname.startsWith(BASE)) { res.writeHead(404).end("not found"); return; }
  let rel = decodeURIComponent(u.pathname.slice(BASE.length)) || "index.html";
  if (rel.includes("..")) { res.writeHead(400).end(); return; }
  let file = path.join(dir, rel);
  if (existsSync(file) && statSync(file).isDirectory()) { rel = path.join(rel, "index.html"); file = path.join(dir, rel); }
  if (!existsSync(file)) {
    // Like GitHub Pages: unknown paths get 404.html (the app shell, for deep links) with status 404.
    const fallback = path.join(dir, "404.html");
    if (existsSync(fallback)) { res.writeHead(404, { "content-type": "text/html; charset=utf-8" }).end(readFileSync(fallback)); return; }
    res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return;
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "max-age=600" });
  res.end(req.method === "HEAD" ? undefined : readFileSync(file));
}).listen(PORT, "127.0.0.1", () => console.log(`PWA on http://127.0.0.1:${PORT}${BASE} (${path.relative(ROOT, dir)})`));
