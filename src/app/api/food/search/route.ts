import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { getSettings } from "@/server/settings";
import { ctx } from "@/server/views";
import { searchFoods } from "@/server/food/search";
import { foodProvider } from "@/server/food/provider";

const Body = z.object({ q: z.string().trim().min(1).max(80), remote: z.boolean().optional(), scope: z.enum(["belgium", "world"]).optional() });

/**
 * Food search (food-search@1). Everything local is searched and ranked at once (your foods, generic foods, recipes,
 * saved meals, products seen before), offline-capable and personalised only with your own diary. Open Food Facts is
 * asked only when `remote` is set (you pressed "Search Open Food Facts"): never as you type, per OFF's rules.
 */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Type at least one character." }, { status: 400 });
  const c = ctx(), d = c.db;
  const t0 = performance.now();
  const results = searchFoods(d, p.data.q, c.today);
  const ms = Math.round((performance.now() - t0) * 10) / 10;
  if (!p.data.remote) return NextResponse.json({ results, remote: null, ms });
  const r = await foodProvider(d).search(p.data.q, p.data.scope ?? getSettings(d).nutrition.searchScope);
  const seen = new Set(results.flatMap((x) => (x.product ? [x.product.code] : x.food?.barcodes.map((b) => b.code) ?? [])));
  return NextResponse.json({ results, remote: r.status === "ok" ? { status: "ok", hits: r.hits.filter((h) => !seen.has(h.code)) } : r, ms });
}
