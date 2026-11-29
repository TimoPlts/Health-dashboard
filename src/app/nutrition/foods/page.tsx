import Link from "next/link";
import { ctx } from "@/server/views";
import { libraryFoods } from "@/server/food/library";
import { Glass, LargeTitle, Page, SectionHeader } from "@/ui/kit";
import { Icon } from "@/ui/icons";
import { FoodLibrary } from "@/ui/food/FoodLibrary";
import { NewFoodButton } from "@/ui/food/FoodActions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Foods · Baseline" };

/** Your food library: saved products, custom foods, recipes and saved meals. Searchable offline. */
export default async function FoodsPage() {
  const c = ctx();
  const foods = libraryFoods(c.db, ["product", "custom", "recipe", "meal"], 1000);
  return (
    <Page accent="food">
      <LargeTitle back={{ href: "/nutrition", label: "Nutrition" }} eyebrow={`${foods.length} in your library`} title="Foods" />
      <div className="mb-4 grid grid-cols-3 gap-2">
        <NewFoodButton />
        <Link href="/nutrition/recipes/new?kind=recipe" transitionTypes={["nav-forward"]} className="surface pressable flex flex-col items-center gap-1 rounded-[var(--radius-md)] p-3 text-[13px] font-semibold"><Icon name="food" size={20} />Recipe</Link>
        <Link href="/nutrition/recipes/new?kind=meal" transitionTypes={["nav-forward"]} className="surface pressable flex flex-col items-center gap-1 rounded-[var(--radius-md)] p-3 text-[13px] font-semibold"><Icon name="copy" size={20} />Saved meal</Link>
      </div>
      {foods.length ? <FoodLibrary foods={foods.map((f) => ({ id: f.id, name: f.name, brand: f.brand, kind: f.kind, basis: f.basis, kcal: f.nutrients.kcal, protein: f.nutrients.protein, favourite: f.favourite, complete: f.complete, barcodes: f.barcodes.map((b) => b.code), corrected: f.corrected.length > 0, verified: f.verified }))} />
        : <Glass className="p-4 text-[14px] text-ink-2">Your library is empty. Scan or search a product while logging, or create a food from its packaging. Saved foods are recognised instantly and work offline.</Glass>}
      <SectionHeader>About the data</SectionHeader>
      <Glass className="p-4 text-[12px] leading-relaxed text-ink-3">
        Products you scan or search come from <span className="font-semibold text-ink-2">Open Food Facts</span> (openfoodfacts.org), a free, volunteer-built database. Its data is available under the Open Database Licence (ODbL 1.0); product images under CC BY-SA 3.0. Values can be incomplete or out of date: check them against the packaging, and correct them here (your corrections stay in Baseline). Only barcodes and search words are sent to Open Food Facts; your diary never leaves this server.
      </Glass>
    </Page>
  );
}
