import { db } from "@/server/db/client";
import { getImage } from "@/server/food/images";
import { isAuthenticated } from "@/server/guard";

/** Product image stored by the server (fetched once from Open Food Facts; CC BY-SA 3.0). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthenticated())) return new Response("unauthorized", { status: 401 });
  const img = getImage(db(), (await params).id);
  if (!img) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(img.data), {
    headers: { "content-type": img.mime, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, no-store, max-age=0" },
  });
}
