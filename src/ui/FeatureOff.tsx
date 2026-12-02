import Link from "next/link";
import { FEATURE_INFO, type FeatureKey } from "@/lib/features";
import { Glass, LargeTitle, Page } from "./kit";
import { TurnOnButton } from "./Personalize";

/** Shown instead of a page whose part of Baseline is turned off (bookmarks keep working). Nothing was deleted. */
export function FeatureOff({ feature }: { feature: FeatureKey }) {
  const f = FEATURE_INFO[feature];
  return (
    <Page>
      <LargeTitle back={{ href: "/", label: "Today" }} title={f.label} />
      <Glass className="p-5" as="div">
        <p className="text-[16px] font-semibold">This part of Baseline is turned off.</p>
        <p className="mt-1 text-[14px] text-ink-2">{f.detail}. Any data you already have is kept; turning it on shows everything again.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <TurnOnButton feature={feature} />
          <Link href="/settings#personalize" className="pressable text-[14px] font-semibold text-ink-2">Personalize Baseline ›</Link>
        </div>
      </Glass>
    </Page>
  );
}
