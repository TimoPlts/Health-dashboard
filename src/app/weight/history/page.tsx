import { serverPort } from "@/server/port";
import { WeightHistoryScreen } from "@/screens/WeightHistoryScreen";
import { featureGate } from "@/server/feature-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Weight history · Baseline" };

/** Web route: load through the DataPort (server adapter), render the shared screen. */
export default async function WeightHistoryPage() {
  const off = featureGate("weight"); // this part of Baseline may be turned off (lib/features.ts)
  if (off) return off;
  return <WeightHistoryScreen h={await serverPort().weight.history()} />;
}
