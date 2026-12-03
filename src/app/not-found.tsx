import Link from "next/link";
import { Icon } from "@/ui/icons";

export const metadata = { title: "Not found · Baseline" };

/** Unknown page, or a food / workout / recipe that no longer exists. */
export default function NotFound() {
  return (
    <div className="safe-top flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="glass glass-pill grid size-14 place-items-center text-ink-3"><Icon name="search" size={26} strokeWidth={2} /></span>
      <h1 className="text-[24px] font-bold tracking-[-0.02em]">Nothing here</h1>
      <p className="max-w-[34ch] text-[15px] text-ink-2">This page does not exist, or the item was deleted.</p>
      <Link href="/" className="pressable inline-flex h-11 items-center rounded-full bg-tint px-5 text-[15px] font-semibold text-on-tint">Back to Today</Link>
    </div>
  );
}
