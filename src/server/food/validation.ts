import { z } from "zod";
import { MAX_PER_100 } from "@/lib/nutrition/nutrients";

/** Request validation shared by the nutrition API routes. Every value has bounds; text is trimmed and capped. */
export const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const MealId = z.string().regex(/^[a-z0-9-]{1,40}$/);
export const Id = z.string().uuid();
/** A library food (uuid) or a built-in generic food (`ref:ciqual:<code>`). */
export const FoodId = z.union([Id, z.string().regex(/^ref:ciqual:\d{1,6}$/)]);
const opt = (max: number) => z.number().min(0).max(max).nullable();
/** Per 100 g / ml: bounded by what is physically possible. */
export const Nutrients100 = z.object({
  kcal: opt(MAX_PER_100.kcal), protein: opt(100), carbs: opt(100), fat: opt(100), satFat: opt(100), sugars: opt(100), fibre: opt(100), salt: opt(100),
});
/** Per serving / quick entry: larger bounds. */
export const NutrientsServing = z.object({
  kcal: opt(10000), protein: opt(1000), carbs: opt(2000), fat: opt(1000), satFat: opt(1000), sugars: opt(2000), fibre: opt(500), salt: opt(100),
});
export const Basis = z.enum(["100g", "100ml", "serving"]);
export const Unit = z.enum(["g", "ml", "serving"]);
export const Serving = z.object({ label: z.string().trim().min(1).max(40), amount: z.number().positive().max(5000) });
export const Amount = z.object({ quantity: z.number().positive().max(20000), unit: Unit, servingLabel: z.string().max(40).nullable().optional() });
export const Text = (max: number) => z.string().trim().max(max);

export const FoodInput = z.object({
  name: Text(80).min(1), brand: Text(60).nullable(), basis: Basis,
  nutrients: z.union([Nutrients100, NutrientsServing]), servings: z.array(Serving).max(8), note: Text(300).nullable(),
  barcode: z.string().max(20).nullable().optional(), verified: z.boolean().optional(),
  storeItem: z.object({ item: z.string().regex(/^2\d{6}$/), weightEncoded: z.boolean() }).nullable().optional(),
}).superRefine((v, ctx) => {
  if (v.basis !== "serving" && !Nutrients100.safeParse(v.nutrients).success) ctx.addIssue({ code: "custom", message: "Values per 100 g / ml are out of range." });
});

export const firstError = (e: z.ZodError) => e.issues[0]?.message && e.issues[0].code === "custom" ? e.issues[0].message : "Check the values you entered.";
