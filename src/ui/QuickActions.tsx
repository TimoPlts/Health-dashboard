"use client";
/**
 * Today's quick actions (rc.5, Concept D): weight, water and supplements as three compact tiles, so the daily logging
 * is one tap away. Each uses the existing logging paths (/api/weight via the weigh-in card, /api/food/water,
 * /api/supplements); nothing new is recorded or calculated here. Only parts that are turned on appear.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { QuickLogData } from "@/server/analytics/weight";
import { post } from "./food/shared";
import { Sheet } from "./controls";
import { Icon, type IconName } from "./icons";
import { cx } from "./kit";
import { WeightTodayCard } from "./WeightTodayCard";

export interface QuickData {
  date: string;
  today: string;
  weight: QuickLogData | null;
  water: { ml: number; targetMl: number | null; quick: number } | null;
  supplements: { taken: number; scheduled: number; next: { id: string; name: string } | null } | null;
}

const tile = "surface pressable flex min-h-[86px] min-w-0 flex-col items-start gap-0.5 p-3 text-left";
const action = "mt-auto pt-1 text-[12.5px] font-semibold text-tint";

function Head({ icon, color, children }: { icon: IconName; color: string; children: string }) {
  return <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2"><span style={{ color }}><Icon name={icon} size={14} strokeWidth={2.2} /></span>{children}</span>;
}

export function QuickActions({ d }: { d: QuickData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const isToday = d.date === d.today;
  const tiles = [];
  if (d.weight) {
    const logged = d.weight.recent[d.weight.today];
    const value = isToday ? logged?.kg ?? null : null;
    const body = (
      <>
        <Head icon="body" color="var(--body)">Weight</Head>
        <span className="num text-[20px] leading-tight font-semibold">{value !== null ? value.toFixed(1) : "—"}<span className="ml-0.5 text-[12px] font-medium text-ink-3">kg</span></span>
        <span className={value !== null ? "mt-auto pt-1 text-[12px] text-ink-3" : action}>{value !== null ? `Logged ${logged!.time}` : "Log weight"}</span>
      </>
    );
    tiles.push(isToday
      ? <Sheet key="w" title="Morning weight" triggerLabel={value !== null ? `Weight ${value.toFixed(1)} kg, edit` : "Log weight"} triggerClassName={tile} trigger={body}>{() => <WeightTodayCard q={d.weight!} />}</Sheet>
      : <Link key="w" href="/weight" className={tile}>{body}</Link>);
  }
  if (d.water) {
    const w = d.water;
    const can = d.date <= d.today;
    tiles.push(
      <button key="h" type="button" className={tile} disabled={pending || !can} aria-label={`Water ${(w.ml / 1000).toFixed(2)} litres${w.targetMl ? ` of ${(w.targetMl / 1000).toFixed(1)}` : ""}. Add ${w.quick} ml`}
        onClick={() => start(async () => { await post("/api/food/water", { action: "add", date: d.date, ml: w.quick }); router.refresh(); })}>
        <Head icon="drop" color="var(--water)">Water</Head>
        <span className="num text-[20px] leading-tight font-semibold">{(w.ml / 1000).toFixed(2).replace(/0$/, "")}<span className="ml-0.5 text-[12px] font-medium text-ink-3">{w.targetMl ? `/ ${(w.targetMl / 1000).toFixed(1)} L` : "L"}</span></span>
        {can && <span className={action}>+ {w.quick} ml</span>}
      </button>,
    );
  }
  if (d.supplements) {
    const s = d.supplements;
    const can = d.date <= d.today && s.next;
    const body = (
      <>
        <Head icon="pill" color="var(--ink-3)">Supplements</Head>
        <span className="num text-[20px] leading-tight font-semibold">{s.taken}<span className="ml-0.5 text-[12px] font-medium text-ink-3">/ {s.scheduled}</span></span>
        <span className={cx(can ? action : "mt-auto pt-1 text-[12px] text-ink-3", "max-w-full truncate")}>{can ? `Take ${s.next!.name}` : s.scheduled ? "All taken" : "None today"}</span>
      </>
    );
    tiles.push(can
      ? <button key="s" type="button" className={tile} disabled={pending} aria-label={`Supplements ${s.taken} of ${s.scheduled}. Mark ${s.next!.name} as taken`}
          onClick={() => start(async () => { await post("/api/supplements", { action: "record", id: s.next!.id, date: d.date, status: "taken" }); router.refresh(); })}>{body}</button>
      : <Link key="s" href={`/nutrition/supplements${isToday ? "" : `?date=${d.date}`}`} className={tile}>{body}</Link>);
  }
  if (!tiles.length) return null;
  return <div className={cx("mb-1 grid gap-2", tiles.length === 3 ? "grid-cols-3" : tiles.length === 2 ? "grid-cols-2" : "grid-cols-1")} aria-label="Quick actions" role="group">{tiles}</div>;
}
