"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "../controls";
import { Icon } from "../icons";
import { cx } from "../kit";
import { FoodForm, type FoodFormValue } from "./FoodForm";
import { BarcodeScanner } from "./BarcodeScanner";
import { post, secondaryBtn } from "./shared";

export function NewFoodSheet({ close }: { close: () => void }) {
  const router = useRouter();
  return <FoodForm mode={{ kind: "create" }} onCancel={close} onSaved={(id) => { close(); router.push(`/nutrition/foods/${id}`); }} />;
}

/** Edit, favourite, refresh from Open Food Facts, reset corrections, add a barcode, delete. */
export function FoodDetailActions({ id, kind, initial, favourite, provider, corrected }: { id: string; kind: "product" | "custom"; initial: FoodFormValue; favourite: boolean; provider: boolean; corrected: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const act = (body: object, ok: (d: Record<string, unknown>) => string) => start(async () => {
    const r = await post<Record<string, unknown>>("/api/food/foods", { ...body, id });
    setMsg(r.ok ? ok(r.data) : r.error);
    router.refresh();
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Sheet title="Edit food" triggerClassName={cx(secondaryBtn, "w-full")} trigger={<><Icon name="edit" size={16} />Edit values</>}>
          {(close) => <FoodForm mode={{ kind: "edit", id }} initial={initial} onCancel={close} onSaved={() => { close(); router.refresh(); setMsg(kind === "product" ? "Saved as your correction. Earlier diary entries keep their values." : "Saved. Earlier diary entries keep their values."); }} />}
        </Sheet>
        <button type="button" disabled={pending} className={secondaryBtn} aria-pressed={favourite} onClick={() => act({ action: "favourite", favourite: !favourite }, () => (favourite ? "Removed from favourites." : "Added to favourites."))}>
          <Icon name="star" size={16} fill={favourite ? "currentColor" : "none"} />{favourite ? "Favourite" : "Add favourite"}
        </button>
        <Sheet title="Add a barcode" triggerClassName={cx(secondaryBtn, "w-full")} trigger={<><Icon name="barcode" size={16} />Add barcode</>} dragToDismiss={false}>
          {(close) => <BarcodeScanner onCode={(code) => start(async () => {
            const r = await post("/api/food/foods", { action: "update", id, food: { ...initial, barcode: code } });
            setMsg(r.ok ? `Barcode ${code} linked.` : r.error); close(); router.refresh();
          })} />}
        </Sheet>
        {provider && <button type="button" disabled={pending} className={secondaryBtn} onClick={() => act({ action: "refresh" }, (d) => (d.gone ? "Open Food Facts no longer has this product; your copy is kept." : (d.changed as string[]).length ? `Updated: ${(d.changed as string[]).join(", ")}. Your corrections were kept.` : "Already up to date."))}><Icon name="sync" size={16} />Check for updates</button>}
      </div>
      {provider && corrected && <button type="button" disabled={pending} className={secondaryBtn} onClick={() => act({ action: "resetCorrections" }, () => "Your corrections were removed; Open Food Facts values restored.")}>Reset my corrections</button>}
      <button type="button" disabled={pending} className="pressable h-11 rounded-full text-[14px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]" onClick={() => { if (confirm("Delete this food from your library? Diary entries keep their logged values.")) start(async () => { const r = await post("/api/food/foods", { action: "delete", id }); if (r.ok) router.push("/nutrition/foods"); else setMsg(r.error); }); }}>
        Delete food
      </button>
      {msg && <p role="status" className="text-[13px] text-ink-2">{msg}</p>}
    </div>
  );
}

export function NewFoodButton() {
  return (
    <Sheet title="New food" triggerClassName="surface flex w-full flex-col items-center gap-1 rounded-[var(--radius-md)] p-3 text-[13px] font-semibold" trigger={<><Icon name="plus" size={20} strokeWidth={2.2} />Food</>}>
      {(close) => <NewFoodSheet close={close} />}
    </Sheet>
  );
}
