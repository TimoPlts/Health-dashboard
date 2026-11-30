import { serverPort } from "@/server/port";
import { WeightHistoryScreen } from "@/screens/WeightHistoryScreen";

export const dynamic = "force-dynamic";
export const metadata = { title: "Weight history · Baseline" };

/** Web route: load through the DataPort (server adapter), render the shared screen. */
export default async function WeightHistoryPage() {
  return <WeightHistoryScreen h={await serverPort().weight.history()} />;
}
