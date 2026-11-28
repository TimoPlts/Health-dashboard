import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { db } from "@/server/db/client";
import { lookupBarcode } from "@/server/food/library";
import { foodProvider } from "@/server/food/provider";

const Body = z.object({ code: z.string().max(32), force: z.boolean().optional(), hint: z.enum(["ean13", "ean8", "upca", "upce"]).optional() });

/**
 * Barcode lookup: your library → local cache → Open Food Facts (only the barcode is sent). POST + same-origin check,
 * because a lookup may cause an outbound request.
 */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const d = db();
  const r = await lookupBarcode(d, foodProvider(d), p.data.code, { force: p.data.force, hint: p.data.hint });
  return NextResponse.json(r);
}
