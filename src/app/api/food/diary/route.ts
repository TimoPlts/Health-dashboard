import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { ctx } from "@/server/views";
import { copyEntries, deleteEntries, entriesFor, logFood, logQuick, setDayComplete, updateEntry } from "@/server/food/diary";
import { Amount, DateStr, firstError, FoodId, Id, MealId, NutrientsServing, Text } from "@/server/food/validation";
import { EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";

// rc.8: every entry you add counts for its day (no eaten/planned choice, no time). `status` survives only as
// "eaten" on update: it counts an entry planned with an earlier version (those are kept, never counted silently).
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("log"), date: DateStr, meal: MealId, foodId: FoodId, amount: Amount }),
  z.object({ action: z.literal("quick"), date: DateStr, meal: MealId, name: Text(60).nullable(), values: NutrientsServing.partial() }),
  z.object({ action: z.literal("update"), id: Id, amount: Amount.optional(), meal: MealId.optional(), date: DateStr.optional(), status: z.literal("eaten").optional(), values: NutrientsServing.partial().optional(), name: Text(60).optional() }),
  z.object({ action: z.literal("delete"), ids: z.array(Id).min(1).max(200) }),
  z.object({ action: z.literal("copy"), ids: z.array(Id).min(1).max(200), toDate: DateStr, toMeal: MealId.optional() }),
  z.object({ action: z.literal("copyMeal"), fromDate: DateStr, meal: MealId, toDate: DateStr, toMeal: MealId.optional() }),
  z.object({ action: z.literal("copyDay"), fromDate: DateStr, toDate: DateStr }),
  z.object({ action: z.literal("complete"), date: DateStr, complete: z.boolean() }),
]);

/** Days you can log: the past and up to 60 days ahead. */
const MAX_AHEAD_DAYS = 60;

/** Food diary: log, edit, move, copy, delete, mark a day complete. Entries planned with an earlier version are never counted until you count them. */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const c = ctx(), d = c.db, b = p.data;
  const limit = new Date(Date.parse(`${c.today}T00:00:00Z`) + MAX_AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
  const dates = [("date" in b ? b.date : undefined), ("toDate" in b ? b.toDate : undefined)].filter((x): x is string => typeof x === "string");
  if (dates.some((x) => x > limit)) return NextResponse.json({ error: "That date is too far ahead." }, { status: 400 });
  const ok = (r: { ok: boolean; error?: string; id?: string; ids?: string[] }) => (r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 400 }));
  switch (b.action) {
    case "log": return ok(logFood(d, { foodId: b.foodId, date: b.date, meal: b.meal, amount: b.amount }));
    case "quick": return ok(logQuick(d, { date: b.date, meal: b.meal, name: b.name, values: { ...EMPTY_NUTRIENTS, ...b.values } }));
    case "update": {
      const cur = d.$client.prepare("select date from diary_entries where id = ?").get(b.id) as { date: string } | undefined;
      if (!cur) return NextResponse.json({ error: "Entry not found." }, { status: 404 });
      return ok(updateEntry(d, b.id, { amount: b.amount, meal: b.meal, date: b.date, status: b.status, values: b.values ? { ...EMPTY_NUTRIENTS, ...b.values } : undefined, name: b.name }));
    }
    case "delete": return NextResponse.json({ ok: true, deleted: deleteEntries(d, b.ids) });
    // Copies are new entries: they count for the day they land on (also copies of earlier planned entries).
    case "copy": return ok(copyEntries(d, b.ids, { date: b.toDate, meal: b.toMeal, status: "eaten" }));
    case "copyMeal": return ok(copyEntries(d, entriesFor(d, b.fromDate, b.meal).map((e) => e.id), { date: b.toDate, meal: b.toMeal ?? b.meal, status: "eaten" }));
    case "copyDay": return ok(copyEntries(d, entriesFor(d, b.fromDate).map((e) => e.id), { date: b.toDate, status: "eaten" }));
    case "complete":
      if (b.date > c.today) return NextResponse.json({ error: "A future day cannot be complete." }, { status: 400 });
      setDayComplete(d, b.date, b.complete);
      return NextResponse.json({ ok: true });
  }
}
