/**
 * Minimal `node:crypto` for the browser worker: SHA-256 (deduplication of provider pages, image ids) via the audited
 * @noble/hashes, UUIDs and random bytes via Web Crypto. Ciphers are deliberately absent: no secrets are stored.
 */
import { sha256 } from "@noble/hashes/sha2.js";

const enc = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const b64url = (b: Uint8Array) => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encode = (b: Uint8Array, e?: string) => (e === "hex" ? hex(b) : e === "base64url" ? b64url(b) : e === "base64" ? b64(b) : new TextDecoder().decode(b));

export function createHash(alg: string) {
  if (alg !== "sha256") throw new Error(`createHash(${alg}) is not available in the PWA`);
  const parts: Uint8Array[] = [];
  const h = {
    update(d: string | Uint8Array) { parts.push(typeof d === "string" ? enc.encode(d) : d); return h; },
    digest(e?: "hex" | "base64url" | "base64") {
      const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let o = 0;
      for (const p of parts) { all.set(p, o); o += p.length; }
      const d = sha256(all);
      return e ? encode(d, e) : d;
    },
  };
  return h;
}
export const randomUUID = () => crypto.randomUUID();
export const randomBytes = (n: number) => { const b = crypto.getRandomValues(new Uint8Array(n)); return { bytes: b, toString: (e?: string) => encode(b, e) }; };
const no = (what: string) => (): never => { throw new Error(`node:crypto ${what} is not available in the PWA`); };
export const createCipheriv = no("createCipheriv");
export const createDecipheriv = no("createDecipheriv");
export const scryptSync = no("scryptSync");
export const timingSafeEqual = no("timingSafeEqual");
export const createHmac = no("createHmac");
export default { createHash, randomUUID, randomBytes };
