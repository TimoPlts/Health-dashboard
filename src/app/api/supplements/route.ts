import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { ctx } from "@/server/views";
import { archiveSupplement, clearRecord, createSupplement, deleteSupplement, recordSupplement, takeAllPlanned, updateSupplement } from "@/server/supplements";
import { DateStr, firstError, Id, NutrientsServing, Text } from "@/server/food/validation";
import { SUPPLEMENT_UNITS, TIMES_OF_DAY } from "@/lib/supplements";

const Dose = z.number().positive().max(100_000);
const Input = z.object({
  name: Text(60).min(1), brand: Text(60).nullable(), dose: Dose, unit: z.enum(SUPPLEMENT_UNITS), timeOfDay: z.enum(TIMES_OF_DAY).nullable(),
  note: Text(300).nullable(), weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  nutrients: NutrientsServing.nullable(), countNutrients: z.boolean(),
});
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), supplement: Input }),
  z.object({ action: z.literal("update"), id: Id, supplement: Input }),
  z.object({ action: z.literal("archive"), id: Id, archived: z.boolean() }),
  z.object({ action: z.literal("delete"), id: Id }),
  z.object({ action: z.literal("record"), id: Id, date: DateStr, status: z.enum(["taken", "skipped"]), dose: Dose.nullable().optional(), unit: z.enum(SUPPLEMENT_UNITS).nullable().optional() }),
  z.object({ action: z.literal("clear"), id: Id, date: DateStr }),
  // marking everything as taken needs an explicit confirmation flag from the dialog
  z.object({ action: z.literal("takeAll"), date: DateStr, confirm: z.literal(true) }),
]);

/** Supplements (supplements@1): your own list, doses and records. Nothing is suggested or sent anywhere. */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const c = ctx(), d = c.db, b = p.data;
  const nf = () => NextResponse.json({ error: "Supplement not found." }, { status: 404 });
  if ("date" in b && b.date > c.today && b.action !== "clear") return NextResponse.json({ error: "You can only record supplements for today or earlier." }, { status: 400 });
  switch (b.action) {
    case "create": return NextResponse.json(createSupplement(d, b.supplement));
    case "update": { const r = updateSupplement(d, b.id, b.supplement); return r.ok ? NextResponse.json(r) : nf(); }
    case "archive": return archiveSupplement(d, b.id, b.archived) ? NextResponse.json({ ok: true }) : nf();
    case "delete": return deleteSupplement(d, b.id) ? NextResponse.json({ ok: true }) : nf();
    case "record": { const r = recordSupplement(d, { supplementId: b.id, date: b.date, status: b.status, dose: b.dose, unit: b.unit }, c.tz); return r.ok ? NextResponse.json(r) : nf(); }
    case "clear": return NextResponse.json({ ok: clearRecord(d, b.id, b.date, c.tz) });
    case "takeAll": return NextResponse.json({ ok: true, taken: takeAllPlanned(d, b.date, c.tz) });
  }
}
