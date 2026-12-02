import { notFound, redirect } from "next/navigation";
import { ctx } from "@/server/views";
import { cachedProduct, getFood } from "@/server/food/library";
import { NUTRIENT_KEYS, NUTRIENT_LABEL, problemText } from "@/lib/nutrition/nutrients";
import { Badge, Glass, LargeTitle, Page, SectionHeader, cx } from "@/ui/kit";
import { FoodDetailActions } from "@/ui/food/FoodActions";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Food · Baseline" };

const fmt = (k: string, v: number | null) => (v === null ? "not given" : k === "kcal" ? `${Math.round(v)} kcal` : `${(Math.round(v * (k === "salt" ? 100 : 10)) / (k === "salt" ? 100 : 10)).toString()} g`);

/** One food: values, servings, barcodes and where the data came from (provider, corrections, verified). */
export default async function FoodPage({ params }: { params: Promise<{ id: string }> }) {
  const off = featureGate("nutrition"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = ctx();
  const f = getFood(c.db, id);
  if (!f) notFound();
  if (f.kind === "recipe" || f.kind === "meal") redirect(`/nutrition/recipes/${id}`);
  const orig = f.providerCode ? cachedProduct(c.db, f.providerCode) : null;
  const u = f.basis === "100ml" ? "ml" : "g";
  return (
    <Page accent="food">
      <LargeTitle back={{ href: "/nutrition/foods", label: "Foods" }} eyebrow={f.brand ?? (f.kind === "custom" ? "Custom food" : "Product")} title={f.name} />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {f.kind === "product" ? <Badge tone="info">Open Food Facts</Badge> : <Badge>Custom</Badge>}
        {f.verified && <Badge tone="ok">checked against packaging</Badge>}
        {f.corrected.length > 0 && <Badge tone="warn">corrected by you</Badge>}
        {f.energyFromKj && <Badge>kcal converted from kJ</Badge>}
        {!f.complete && <Badge tone="warn">incomplete</Badge>}
      </div>
      {f.imageId && (
        // Served by Baseline from its own copy; the image host is never contacted by the browser.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/food/image/${f.imageId}`} alt={`Package of ${f.name}`} className="mb-3 h-36 w-auto rounded-[18px] bg-white object-contain p-2" />
      )}
      <Glass className="p-4">
        <div className="mb-2 text-[13px] font-semibold text-ink-3">Per 100 {u}</div>
        <dl className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-4 gap-y-1.5 text-[15px]">
          {NUTRIENT_KEYS.map((k) => (
            <div key={k} className="contents">
              <dt className={cx(k === "satFat" || k === "sugars" ? "pl-3 text-ink-2" : "font-medium")}>{k === "satFat" ? "of which saturated" : k === "sugars" ? "of which sugars" : NUTRIENT_LABEL[k]}</dt>
              <dd className={cx("num text-right font-semibold", f.nutrients[k] === null && "text-ink-4")}>{fmt(k, f.nutrients[k])}</dd>
              <dd className="num w-28 text-right text-[12px] text-ink-3">{f.corrected.includes(k) && orig ? `OFF: ${fmt(k, orig.nutrients[k])}` : ""}</dd>
            </div>
          ))}
        </dl>
        {f.problems.length > 0 && <ul className="mt-3 rounded-[14px] bg-[color-mix(in_oklab,var(--warn)_12%,transparent)] p-3 text-[13px]">{f.problems.map((p, i) => <li key={i}>{problemText(p)}</li>)}</ul>}
      </Glass>

      <SectionHeader>Servings &amp; barcodes</SectionHeader>
      <Glass className="flex flex-col gap-1 p-4 text-[14px]">
        {f.servings.length ? f.servings.map((s) => <div key={s.label} className="flex justify-between"><span>{s.label}</span><span className="num text-ink-2">{s.amount} {u}</span></div>) : <p className="text-ink-3">No serving sizes: log by {u}.</p>}
        <div className="mt-2 border-t border-hairline pt-2">
          {f.barcodes.length ? f.barcodes.map((b) => <div key={b.code} className="num flex justify-between text-ink-2"><span>{b.code}</span><span className="text-[12px] text-ink-3">{b.kind === "store_item" ? `in-store item${b.weightEncoded ? ", weight in label" : ""}` : "barcode"}</span></div>) : <p className="text-ink-3">No barcode linked.</p>}
        </div>
      </Glass>

      <SectionHeader>Actions</SectionHeader>
      <FoodDetailActions id={f.id} kind={f.kind as "product" | "custom"} favourite={f.favourite} provider={Boolean(f.providerCode)} corrected={f.corrected.length > 0}
        initial={{ name: f.name, brand: f.brand, basis: f.basis, nutrients: f.nutrients, servings: f.servings, note: f.note }} />

      {f.kind === "product" && (
        <p className="mt-4 px-1 text-[11px] leading-snug text-ink-3">
          Source: Open Food Facts product {f.providerCode}{orig?.lastModifiedMs ? `, last edited there ${new Date(orig.lastModifiedMs).toISOString().slice(0, 10)}` : ""}. Data © Open Food Facts contributors, Open Database Licence; image CC BY-SA 3.0. Your corrections are stored in Baseline only.
        </p>
      )}
      {f.note && <p className="mt-2 px-1 text-[13px] text-ink-2">{f.note}</p>}
    </Page>
  );
}
