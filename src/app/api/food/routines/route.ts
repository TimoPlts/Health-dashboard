import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { ctx } from "@/server/views";
import { applyRoutine, createRoutine, deleteRoutine, duplicateRoutine, routineFromDay, undoApplication, updateRoutine } from "@/server/food/routines";
import { Amount, DateStr, firstError, FoodId, Id, MealId, Text } from "@/server/food/validation";

const Weekdays = z.array(z.number().int().min(0).max(6)).max(7);
const Item = z.union([
  z.object({ keep: z.number().int().min(0).max(500), quantity: z.number().positive().max(20000).optional(), meal: MealId.optional() }),
  z.object({ foodId: FoodId, amount: Amount, meal: MealId }),
]);
const Name = Text(60).min(1);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: Name, note: Text(300).nullable().optional(), items: z.array(Item).max(200), supplementIds: z.array(Id).max(50).optional(), weekdays: Weekdays.optional() }),
  z.object({ action: z.literal("fromDay"), date: DateStr, name: Name, includeSupplements: z.boolean().optional() }),
  z.object({ action: z.literal("update"), id: Id, name: Name.optional(), note: Text(300).nullable().optional(), favourite: z.boolean().optional(), weekdays: Weekdays.optional(), items: z.array(Item).max(200).optional(), supplementIds: z.array(Id).max(50).optional() }),
  z.object({ action: z.literal("duplicate"), id: Id }),
  z.object({ action: z.literal("delete"), id: Id }),
  z.object({ action: z.literal("apply"), id: Id, date: DateStr, mode: z.enum(["append", "replace"]).optional(), force: z.boolean().optional() }),
  z.object({ action: z.literal("undo"), applicationId: Id }),
]);

/** Days a routine can be applied to: the past and up to 60 days ahead, like the diary. */
const MAX_AHEAD_DAYS = 60;

/** Daily routines (routines@1): save, edit and apply full days of food and supplements. */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const c = ctx(), d = c.db, b = p.data;
  const out = (r: { ok: boolean; error?: string } & Record<string, unknown>, status = 400) => (r.ok ? NextResponse.json(r) : NextResponse.json(r, { status }));
  switch (b.action) {
    case "create": return out(createRoutine(d, b));
    case "fromDay": return out(routineFromDay(d, b.date, b.name, { includeSupplements: b.includeSupplements }));
    case "update": return out(updateRoutine(d, b.id, b), 404);
    case "duplicate": return out(duplicateRoutine(d, b.id), 404);
    case "delete": return deleteRoutine(d, b.id) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Routine not found." }, { status: 404 });
    case "apply": {
      const limit = new Date(Date.parse(`${c.today}T00:00:00Z`) + MAX_AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
      if (b.date > limit) return NextResponse.json({ error: "That date is too far ahead." }, { status: 400 });
      // rc.8: applied food counts for that day, like everything else you add.
      const r = applyRoutine(d, { routineId: b.id, date: b.date, today: c.today, status: "eaten", mode: b.mode, force: b.force });
      // conflict and duplicate are questions for you, not errors: 409 with the details
      return r.ok ? NextResponse.json(r) : NextResponse.json(r, { status: r.reason === "conflict" || r.reason === "duplicate" ? 409 : 400 });
    }
    case "undo": return out(undoApplication(d, b.applicationId));
  }
}
