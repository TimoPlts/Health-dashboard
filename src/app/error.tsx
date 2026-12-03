"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Icon } from "@/ui/icons";

/**
 * Shown when a page fails to load (database busy, a bug). Keeps the app's look, offers a retry and a way home. No
 * error details are shown (they could contain data); the server log has them.
 */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("page error", error.digest ?? ""); }, [error]);
  return (
    <div className="safe-top flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="glass glass-pill grid size-14 place-items-center text-warn"><Icon name="alert" size={26} strokeWidth={2} /></span>
      <h1 className="text-[24px] font-bold tracking-[-0.02em]">This page could not load</h1>
      <p className="max-w-[34ch] text-[15px] text-ink-2">Your data is safe. Try again; if it keeps happening, the server log has the details{error.digest ? ` (reference ${error.digest})` : ""}.</p>
      <div className="flex gap-2">
        <button type="button" onClick={reset} className="pressable h-11 rounded-full bg-tint px-5 text-[15px] font-semibold text-on-tint">Try again</button>
        <Link href="/" className="pressable inline-flex h-11 items-center rounded-full bg-[var(--fill-2)] px-5 text-[15px] font-semibold">Today</Link>
      </div>
    </div>
  );
}
