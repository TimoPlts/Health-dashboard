/**
 * Encrypted portable backup (backup-crypto@1). Pure Web Crypto, so the same code runs in the browser (PWA) and in
 * Node ≥ 22 (the Windows app can write a migration file the iPhone can read). No dependencies.
 *
 * File layout (all integers big-endian):
 *   "BLBACKUP" (8 bytes) · u32 header length · header JSON (UTF-8) · AES-GCM ciphertext
 * Header (public, authenticated as AES-GCM additional data, so any change is detected):
 *   { format: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt }, cipher: { name: "AES-GCM", iv },
 *     created, kind }
 * Plaintext: u32 meta length · meta JSON { sha256, bytes, ... } · payload bytes. The payload digest sits INSIDE the
 * encryption, so the file reveals nothing about the content, and the digest is checked again after decryption.
 *
 * Key: PBKDF2-HMAC-SHA-256, 600,000 iterations (OWASP 2023 guidance for PBKDF2-SHA-256), 16-byte random salt,
 * AES-256-GCM with a 12-byte random IV. Argon2 is not available in Web Crypto. A wrong passphrase and a damaged file
 * are indistinguishable by design (both fail authentication).
 */

const MAGIC = new TextEncoder().encode("BLBACKUP");
export const BACKUP_ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000, MAX_ITERATIONS = 10_000_000;
export const MIN_PASSPHRASE = 10;

export interface BackupHeader {
  format: 1;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string };
  created: string;
  /** What the payload is, e.g. "sqlite" (a whole database file) or "baseline-export" (JSON from the Windows app). */
  kind: string;
}
export interface BackupMeta { sha256: string; bytes: number; [k: string]: unknown }

export class BackupError extends Error {
  constructor(readonly code: "not_backup" | "unsupported" | "auth" | "integrity" | "passphrase", message: string) { super(message); }
}

const subtle = () => globalThis.crypto.subtle;
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
const readU32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(at);
const concat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

export const sha256Hex = async (data: Uint8Array) => hex(await subtle().digest("SHA-256", data as BufferSource));

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number) {
  const base = await subtle().importKey("raw", new TextEncoder().encode(passphrase.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptBackup(payload: Uint8Array, passphrase: string, opts: { kind: string; meta?: Record<string, unknown>; iterations?: number; now?: Date } ): Promise<Uint8Array> {
  if (passphrase.length < MIN_PASSPHRASE) throw new BackupError("passphrase", `Use a passphrase of at least ${MIN_PASSPHRASE} characters.`);
  const iterations = opts.iterations ?? BACKUP_ITERATIONS;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header: BackupHeader = {
    format: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt: b64(salt) }, cipher: { name: "AES-GCM", iv: b64(iv) },
    created: (opts.now ?? new Date()).toISOString(), kind: opts.kind,
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const meta: BackupMeta = { ...opts.meta, sha256: await sha256Hex(payload), bytes: payload.length };
  const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
  const key = await deriveKey(passphrase, salt, iterations);
  const plain = concat(u32(metaBytes.length), metaBytes, payload);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: headerBytes }, key, plain));
  return concat(MAGIC, u32(headerBytes.length), headerBytes, ct);
}

/** Reads the public header without a passphrase (to show the date and kind before asking for it). */
export function readBackupHeader(file: Uint8Array): { header: BackupHeader; headerBytes: Uint8Array; body: Uint8Array } {
  if (file.length < 12 || MAGIC.some((b, i) => file[i] !== b)) throw new BackupError("not_backup", "This is not a Baseline backup file.");
  const len = readU32(file, 8);
  if (len > 4096 || 12 + len > file.length) throw new BackupError("not_backup", "This backup file is damaged.");
  const headerBytes = file.subarray(12, 12 + len);
  let header: BackupHeader;
  try { header = JSON.parse(new TextDecoder().decode(headerBytes)) as BackupHeader; } catch { throw new BackupError("not_backup", "This backup file is damaged."); }
  if (header.format !== 1 || header.kdf?.name !== "PBKDF2" || header.kdf.hash !== "SHA-256" || header.cipher?.name !== "AES-GCM") throw new BackupError("unsupported", "This backup was made by a newer version of Baseline.");
  const it = header.kdf.iterations;
  if (!Number.isInteger(it) || it < MIN_ITERATIONS || it > MAX_ITERATIONS) throw new BackupError("not_backup", "This backup file is damaged.");
  return { header, headerBytes, body: file.subarray(12 + len) };
}

export async function decryptBackup(file: Uint8Array, passphrase: string): Promise<{ header: BackupHeader; meta: BackupMeta; payload: Uint8Array }> {
  const { header, headerBytes, body } = readBackupHeader(file);
  let salt: Uint8Array, iv: Uint8Array;
  try { salt = unb64(header.kdf.salt); iv = unb64(header.cipher.iv); } catch { throw new BackupError("not_backup", "This backup file is damaged."); }
  if (salt.length !== 16 || iv.length !== 12) throw new BackupError("not_backup", "This backup file is damaged.");
  const key = await deriveKey(passphrase, salt, header.kdf.iterations);
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: headerBytes as BufferSource }, key, body as BufferSource));
  } catch {
    throw new BackupError("auth", "Wrong passphrase, or the file was changed or damaged.");
  }
  const mlen = readU32(plain, 0);
  const meta = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + mlen))) as BackupMeta;
  const payload = plain.subarray(4 + mlen);
  if (payload.length !== meta.bytes || (await sha256Hex(payload)) !== meta.sha256) throw new BackupError("integrity", "The backup content does not match its checksum.");
  return { header, meta, payload };
}
