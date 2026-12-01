import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { db } from "@/server/db/client";
import { duplicateRecipe, saveRecipe } from "@/server/food/diary";
import { deleteFood, getFood } from "@/server/food/library";
import { Amount, firstError, FoodId, Id, Text } from "@/server/food/validation";

const Recipe = z.object({
  kind: z.enum(["recipe", "meal"]), name: Text(80).min(1), note: Text(500).nullable(),
  cookedGrams: z.number().positive().max(50000).nullable(), servings: z.number().min(1).max(100),
  items: z.array(z.object({ foodId: FoodId, amount: Amount })).min(1).max(60),
});
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), recipe: Recipe }),
  z.object({ action: z.literal("update"), id: Id, recipe: Recipe }),
  z.object({ action: z.literal("duplicate"), id: Id }),
  z.object({ action: z.literal("delete"), id: Id }),
]);

/** Recipes (one dish, logged by weight or serving) and saved meals (logged as their separate foods). */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: firstError(p.error) }, { status: 400 });
  const d = db(), b = p.data;
  if (b.action === "delete") {
    const f = getFood(d, b.id);
    if (!f || (f.kind !== "recipe" && f.kind !== "meal")) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });
    deleteFood(d, b.id);
    return NextResponse.json({ ok: true });
  }
  const r = b.action === "create" ? saveRecipe(d, b.recipe) : b.action === "update" ? saveRecipe(d, b.recipe, b.id) : duplicateRecipe(d, b.id);
  return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 400 });
}
