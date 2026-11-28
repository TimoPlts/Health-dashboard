import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { ctx } from "@/server/views";
import { addWater, deleteWater } from "@/server/food/diary";
import { DateStr, Id } from "@/server/food/validation";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), date: DateStr, ml: z.number().min(10).max(5000) }),
  z.object({ action: z.literal("delete"), id: Id }),
]);

/** Water log (ml). Separate from food energy. */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Enter between 10 and 5000 ml." }, { status: 400 });
  const c = ctx(), b = p.data;
  if (b.action === "add") {
    if (b.date > c.today) return NextResponse.json({ error: "That date is in the future." }, { status: 400 });
    return NextResponse.json({ ok: true, id: addWater(c.db, b.date, b.ml) });
  }
  return deleteWater(c.db, b.id) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found." }, { status: 404 });
}
