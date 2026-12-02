import { notFound } from "next/navigation";
import { ctx } from "@/server/views";
import { getRoutine, listRoutines } from "@/server/food/routines";
import { listSupplements } from "@/server/supplements";
import { foodPicker } from "@/server/analytics/nutrition";
import { getSettings } from "@/server/settings";
import { LargeTitle, Page } from "@/ui/kit";
import { RoutineEditor } from "@/ui/food/Routines";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Routine · Baseline" };

/** Edit one daily routine. Changes never affect days it was already applied to. */
export default async function RoutinePage({ params }: { params: Promise<{ id: string }> }) {
  const off = featureGate("routines"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  const { id } = await params;
  const c = ctx();
  const r = getRoutine(c.db, id);
  if (!r) notFound();
  const others = listRoutines(c.db).filter((x) => x.id !== id).map((x) => ({ id: x.id, name: x.name, weekdays: x.weekdays }));
  const supplements = listSupplements(c.db, c.tz).map((s) => ({ id: s.id, name: s.name, dose: s.dose, unit: s.unit }));
  return (
    <Page accent="food">
      <LargeTitle back={{ href: "/nutrition/routines", label: "Routines" }} eyebrow="Daily routine" title={r.name} />
      <RoutineEditor id={r.id} name={r.name} favourite={r.favourite} weekdays={r.weekdays} items={r.items} supplementIds={r.supplementIds} supplements={supplements}
        meals={getSettings(c.db).nutrition.meals} picker={foodPicker(c.db, c.today)} today={c.today} others={others} />
    </Page>
  );
}
