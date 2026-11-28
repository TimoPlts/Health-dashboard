import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { DB } from "../db/client";
import * as t from "../db/schema";
import { safeImageUrl } from "@/lib/nutrition/off";

/**
 * Product images are fetched once by the server and served from /api/food/image/<id>, so the phone never makes a
 * request to a third party (no IP address or referrer leak, and CSP keeps img-src 'self'). Only Open Food Facts' image
 * host, ≤ 300 KB, and a JPEG/PNG/WebP whose bytes match the declared type are accepted.
 */
export const MAX_IMAGE_BYTES = 300_000;
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};

export const imageId = (url: string) => createHash("sha256").update(url).digest("hex").slice(0, 32);

export async function fetchProductImage(db: DB, rawUrl: string | null, ua: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const url = safeImageUrl(rawUrl);
  if (!url) return null;
  const id = imageId(url);
  if (db.select({ id: t.foodImages.id }).from(t.foodImages).where(eq(t.foodImages.id, id)).get()) return id;
  try {
    const res = await fetchImpl(url, { headers: { "user-agent": ua }, signal: AbortSignal.timeout(8_000), redirect: "error", cache: "no-store" });
    if (res.status !== 200) { await res.body?.cancel().catch(() => {}); return null; }
    const mime = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!(mime in MAGIC) || Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) { await res.body?.cancel().catch(() => {}); return null; }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES || !MAGIC[mime]!(buf)) return null;
    db.insert(t.foodImages).values({ id, mime, data: buf, sourceUrl: url, fetchedAt: Date.now() }).onConflictDoNothing().run();
    return id;
  } catch {
    return null;
  }
}

export function getImage(db: DB, id: string) {
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  return db.select().from(t.foodImages).where(eq(t.foodImages.id, id)).get() ?? null;
}
