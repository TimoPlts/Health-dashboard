import { db } from "./db/client";
import { featureOn } from "./features";
import { FeatureOff } from "@/ui/FeatureOff";
import type { FeatureKey } from "@/lib/features";

/** At the top of a page: `const off = featureGate("wearable"); if (off) return off;` (null when the part is on). */
export function featureGate(key: FeatureKey) {
  return featureOn(db(), key) ? null : <FeatureOff feature={key} />;
}
