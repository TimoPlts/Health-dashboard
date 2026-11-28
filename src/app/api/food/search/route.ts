import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { db } from "@/server/db/client";
import { getSettings } from "@/server/settings";
import { searchCache, searchLibrary } from "@/server/food/library";
import { foodProvider } from "@/server/food/provider";

const Body = z.object({ q: z.string().trim().min(1).max(80), remote: z.boolean().optional(), scope: z.enum(["belgium", "world"]).optional() });

/**
 * Food search. Your library and cached products are searched locally (offline-capable). Open Food Facts is asked only
 * when `remote` is set (you pressed "Search Open Food Facts"): never as you type, per OFF's rules.
 */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Type at least one character." }, { status: 400 });
  const d = db();
  const library = searchLibrary(d, p.data.q);
  const mine = new Set(library.flatMap((f) => f.barcodes.map((b) => b.code)));
  const cached = searchCache(d, p.data.q).filter((c) => !mine.has(c.code));
  if (!p.data.remote) return NextResponse.json({ library, cached, remote: null });
  const r = await foodProvider(d).search(p.data.q, p.data.scope ?? getSettings(d).nutrition.searchScope);
  const seen = new Set([...mine, ...cached.map((c) => c.code)]);
  return NextResponse.json({ library, cached, remote: r.status === "ok" ? { status: "ok", hits: r.hits.filter((h) => !seen.has(h.code)) } : r });
}
