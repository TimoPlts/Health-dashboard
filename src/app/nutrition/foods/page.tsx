import Link from "next/link";
import { ctx } from "@/server/views";
import { libraryFoods } from "@/server/food/library";
import { Glass, LargeTitle, Page, SectionHeader } from "@/ui/kit";
import { Icon } from "@/ui/icons";
import { FoodLibrary } from "@/ui/food/FoodLibrary";
import { NewFoodButton } from "@/ui/food/FoodActions";
import { GenericFoods } from "@/ui/food/GenericFoods";
import { genericFavouriteIds } from "@/server/food/library";
import { REFERENCE_FOODS, REFERENCE_SOURCE } from "@/lib/nutrition/reference";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Foods · Baseline" };

/** Your food library: saved products, custom foods, recipes and saved meals. Searchable offline. */
export default async function FoodsPage() {
  const off = featureGate("nutrition"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const c = ctx();
  const foods = libraryFoods(c.db, ["product", "custom", "recipe", "meal"], 1000);
  const favs = genericFavouriteIds(c.db);
  const generic = REFERENCE_FOODS.map((f) => ({ id: f.id, name: f.name, category: f.category, kcal: f.nutrients.kcal, protein: f.nutrients.protein, favourite: favs.has(f.id) }));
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
      <SectionHeader>Generic foods</SectionHeader>
      <p className="-mt-1 mb-2 px-1 text-[12px] text-ink-3">{generic.length} everyday foods that work offline, raw and cooked listed separately. Search finds them in Dutch, English and French.</p>
      <GenericFoods rows={generic} />
      <SectionHeader>About the data</SectionHeader>
      <Glass className="p-4 text-[12px] leading-relaxed text-ink-3">
        Products you scan or search come from <span className="font-semibold text-ink-2">Open Food Facts</span> (openfoodfacts.org), a free, volunteer-built database. Its data is available under the Open Database Licence (ODbL 1.0); product images under CC BY-SA 3.0. Values can be incomplete or out of date: check them against the packaging, and correct them here (your corrections stay in Baseline). Only barcodes and search words are sent to Open Food Facts; your diary never leaves your own device.
        <br /><br />Generic foods come from the <span className="font-semibold text-ink-2">ANSES-CIQUAL</span> French food composition table {REFERENCE_SOURCE.version} (ciqual.anses.fr, doi:{REFERENCE_SOURCE.doi}), {REFERENCE_SOURCE.licence}. Values per 100 g are copied unchanged; nutrients the table did not analyse stay unknown. The selection and the Dutch names are Baseline&apos;s. To change a value, make your own copy from the food (when adding it).
      </Glass>
    </Page>
  );
}
