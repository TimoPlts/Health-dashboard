import { notFound } from "next/navigation";
import { ctx, suggestedMeal } from "@/server/views";
import { foodsByIds, getFood } from "@/server/food/library";
import { recipeItemsOf } from "@/server/food/diary";
import { getSettings } from "@/server/settings";
import { EMPTY_NUTRIENTS } from "@/lib/nutrition/nutrients";
import { Badge, Glass, LargeTitle, Page } from "@/ui/kit";
import { RecipeEditor, type RecipeItemInit } from "@/ui/food/RecipeEditor";
import { LogRecipe } from "@/ui/food/LogRecipe";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recipe · Baseline" };

/** Create or edit a recipe / saved meal (id "new" with ?kind=recipe|meal). */
export default async function RecipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const off = featureGate("nutrition"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const { id } = await params;
  const sp = await searchParams;
  const c = ctx();
  const meals = getSettings(c.db).nutrition.meals;
  if (id === "new") {
    const kind = sp.kind === "meal" ? "meal" : "recipe";
    return (
      <Page accent="food">
        <LargeTitle back={{ href: "/nutrition/foods", label: "Foods" }} eyebrow={kind === "meal" ? "New saved meal" : "New recipe"} title={kind === "meal" ? "Saved meal" : "Recipe"} />
        <RecipeEditor id={null} kind={kind} name="" note={null} cookedGrams={null} servings={kind === "meal" ? 1 : 2} items={[]} />
      </Page>
    );
  }
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const f = getFood(c.db, id);
  if (!f || (f.kind !== "recipe" && f.kind !== "meal")) notFound();
  const rows = recipeItemsOf(c.db, id);
  const live = new Map(foodsByIds(c.db, rows.map((r) => r.foodId).filter((x): x is string => Boolean(x))).map((x) => [x.id, x]));
  const missing = rows.filter((r) => !r.foodId || !live.has(r.foodId)).length;
  // Ingredients use the food's current values when it still exists (edits flow into the recipe when you save it);
  // a deleted ingredient is shown from its stored snapshot.
  const items: RecipeItemInit[] = rows.map((r) => {
    const cur = r.foodId ? live.get(r.foodId) : undefined;
    return {
      food: cur ? { id: cur.id, name: cur.name, brand: cur.brand, basis: cur.basis, nutrients: cur.nutrients, servings: cur.servings }
        : { id: r.foodId ?? "00000000-0000-4000-8000-000000000000", name: `${r.name} (deleted)`, brand: null, basis: r.basis, nutrients: { ...EMPTY_NUTRIENTS, ...r.per }, servings: r.servingLabel && r.servingAmount ? [{ label: r.servingLabel, amount: r.servingAmount }] : [] },
      quantity: r.quantity, unit: r.unit, servingLabel: r.servingLabel,
    };
  });
  return (
    <Page accent="food">
      <LargeTitle back={{ href: "/nutrition/foods", label: "Foods" }} eyebrow={f.kind === "meal" ? "Saved meal" : "Recipe"} title={f.name} />
      {sp.saved && <div className="mb-3"><Badge tone="ok">Saved</Badge></div>}
      <Glass thick className="mb-4 p-4">
        <LogRecipe food={{ id: f.id, name: f.name, brand: null, kind: f.kind, basis: f.basis, nutrients: f.nutrients, servings: f.servings, favourite: f.favourite, complete: f.complete }}
          today={c.today} meal={suggestedMeal(meals.map((m) => m.id), Date.now(), c.tz)} meals={meals} />
      </Glass>
      {missing > 0 && <p className="mb-3 rounded-[14px] bg-[color-mix(in_oklab,var(--warn)_12%,transparent)] p-3 text-[13px]">{missing} ingredient{missing === 1 ? " was" : "s were"} deleted from your foods. Remove {missing === 1 ? "it" : "them"} (or add a replacement) before saving changes.</p>}
      <RecipeEditor id={f.id} kind={f.kind} name={f.name} note={f.note} cookedGrams={f.recipe?.cookedGrams ?? null} servings={f.recipe?.servings ?? 1} items={items} />
    </Page>
  );
}
