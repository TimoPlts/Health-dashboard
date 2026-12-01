/**
 * `node:zlib`, `node:path`, `node:fs` and `node:os` stand-ins for the browser worker.
 * - zlib: the PWA keeps the hash of each provider response (deduplication) but not its body. Bodies are large,
 *   Google data can be synced again, and nothing on the phone re-reads them.
 * - path: some server modules build paths at import time; nothing reads files in the PWA.
 * - fs / os: there is no file system; any call is a bug and throws.
 */
export const gzipSync = (_b: unknown) => new Uint8Array(0);
export const gunzipSync = (_b: unknown): never => { throw new Error("Raw provider responses are not kept in the PWA"); };

const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+/g, "/");
export const sep = "/";
export const join = (...p: string[]) => norm(p.filter(Boolean).join("/"));
export const resolve = (...p: string[]) => join(...p);
export const dirname = (p: string) => norm(p).replace(/\/[^/]*$/, "") || "/";
export const basename = (p: string, ext?: string) => { const b = norm(p).split("/").pop() ?? ""; return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; };
export const extname = (p: string) => /\.[^./]*$/.exec(p)?.[0] ?? "";
export const relative = (_a: string, b: string) => b;
export const isAbsolute = (p: string) => p.startsWith("/");

const no = (what: string) => (): never => { throw new Error(`${what} is not available in the PWA (no file system)`); };
export const existsSync = () => false;
export const readFileSync = no("readFileSync");
export const writeFileSync = no("writeFileSync");
export const mkdirSync = no("mkdirSync");
export const readdirSync = no("readdirSync");
export const statSync = no("statSync");
export const unlinkSync = no("unlinkSync");
export const rmSync = no("rmSync");
export const renameSync = no("renameSync");
export const openSync = no("openSync");
export const closeSync = no("closeSync");
export const writeSync = no("writeSync");
export const copyFileSync = no("copyFileSync");
export const appendFileSync = no("appendFileSync");
export const createWriteStream = no("createWriteStream");
export const once = no("events.once");
export class EventEmitter { on() { return this; } off() { return this; } emit() { return false; } }
export const fileURLToPath = (u: string | URL) => String(u);
export const promisify = no("util.promisify");
export const realpathSync = Object.assign(no("realpathSync"), { native: no("realpathSync.native") });
export const homedir = () => "/";
export const tmpdir = () => "/tmp";
export const platform = () => "browser";
export default {
  gzipSync, gunzipSync, sep, join, resolve, dirname, basename, extname, relative, isAbsolute,
  existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, unlinkSync, rmSync, renameSync, homedir, tmpdir, platform,
};
