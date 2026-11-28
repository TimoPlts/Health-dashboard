import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { db } from "@/server/db/client";
import { getSettings, setSetting } from "@/server/settings";
import { normaliseNutritionSettings } from "@/lib/nutrition/settings";

const t = (min: number, max: number) => z.number().min(min).max(max).nullable();
const Body = z.object({
  targets: z.object({ kcal: t(500, 10000), protein: t(1, 600), carbs: t(1, 1500), fat: t(1, 500), fibre: t(1, 150) }).optional(),
  meals: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), name: z.string().trim().min(1).max(30) })).min(1).max(8).optional(),
  waterTargetMl: t(250, 10000).optional(),
  waterQuickMl: z.array(z.number().min(10).max(3000)).min(1).max(4).optional(),
  searchScope: z.enum(["belgium", "world"]).optional(),
  offContact: z.string().trim().regex(/^[\w.+@:/-]{3,80}$/).nullable().optional(),
});

/** Nutrition preferences. Targets are yours to set; none are assumed. */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Check the values." }, { status: 400 });
  const d = db();
  if (p.data.meals && new Set(p.data.meals.map((m) => m.id)).size !== p.data.meals.length) return NextResponse.json({ error: "Meal names must be unique." }, { status: 400 });
  setSetting(d, "nutrition", normaliseNutritionSettings({ ...getSettings(d).nutrition, ...p.data }));
  return NextResponse.json({ ok: true });
}
