/**
 * Starts the PRODUCTION build (`next start`) for performance runs: a copy of a FICTIONAL stress database, an isolated
 * throwaway runtime home and secrets, the scheduler off, and every outbound connection refused
 * (scripts/perf/block-network.cjs). Used by http-bench.ts and browser-bench.ts. Run `npm run build` first.
 */
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { hashPassword } from "../../src/server/crypto";

export interface PerfServer { base: string; home: string; dbPath: string; password: string; startupMs: number; child: ChildProcess; login(): Promise<string>; rssMb(): number | null; stop(): Promise<void> }
/** reuse: start again on the home (and password) of a stopped server, e.g. to test state that survives a restart. srcDb null = empty database. */
export interface PerfOptions { reuse?: { home: string; password: string }; keepHome?: boolean; env?: Record<string, string> }

export async function startPerfServer(srcDb: string | null, port: number, opts: PerfOptions = {}): Promise<PerfServer> {
  const base = `http://127.0.0.1:${port}`;
  const home = opts.reuse?.home ?? mkdtempSync(path.join(os.tmpdir(), "baseline-perf-"));
  const dbPath = path.join(home, "perf.db");
  if (!opts.reuse && srcDb) copyFileSync(srcDb, dbPath);
  const password = opts.reuse?.password ?? randomBytes(12).toString("hex");
  const t0 = performance.now();
  const child = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-H", "127.0.0.1", "-p", String(port)], {
    env: {
      ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", BASELINE_HOME: home, DATABASE_PATH: dbPath,
      APP_PASSWORD_HASH: hashPassword(password), SESSION_SECRET: randomBytes(32).toString("base64"), ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      APP_BASE_URL: base, HOME_TIME_ZONE: "Europe/Brussels", BASELINE_DISABLE_SCHEDULER: "1", DEMO_MODE: "",
      NODE_OPTIONS: `--require ${path.resolve("scripts/perf/block-network.cjs")}`, ...opts.env,
    },
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  let log = "";
  child.stdout!.on("data", (b) => (log += b)); child.stderr!.on("data", (b) => (log += b));
  let startupMs = -1;
  for (let i = 0; i < 600 && startupMs < 0; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) startupMs = performance.now() - t0; } catch { /* not yet */ }
    if (startupMs < 0) await new Promise((r) => setTimeout(r, 100));
  }
  const stop = async () => {
    if (process.platform === "win32") { try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* gone */ } }
    else child.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 500));
    if (!opts.keepHome) rmSync(home, { recursive: true, force: true });
  };
  if (startupMs < 0) { await stop(); throw new Error(`server did not start:\n${log.slice(-2000)}`); }
  return {
    base, home, dbPath, password, startupMs, child, stop,
    async login() {
      const fd = new FormData(); fd.set("password", password);
      const r = await fetch(`${base}/api/auth/login`, { method: "POST", body: fd, headers: { origin: base } });
      if (!r.ok) throw new Error(`login failed: ${r.status}`);
      return r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    },
    rssMb() {
      if (process.platform !== "win32") return null;
      try {
        const ps = `$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize; $ids = @(${child.pid}); do { $n = $ids.Count; $ids = @($ids + ($all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object { $_.ProcessId })) | Select-Object -Unique } while ($ids.Count -gt $n); ($all | Where-Object { $ids -contains $_.ProcessId } | Measure-Object WorkingSetSize -Sum).Sum`;
        return Math.round(Number(execFileSync("powershell.exe", ["-NoProfile", "-Command", ps], { encoding: "utf8" }).trim()) / 1e6);
      } catch { return null; }
    },
  };
}
