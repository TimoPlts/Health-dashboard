import { redirect } from "next/navigation";
import { db } from "@/server/db/client";
import { featureState } from "@/server/features";
import { LargeTitle, Page } from "@/ui/kit";
import { Onboarding } from "@/ui/Personalize";

export const dynamic = "force-dynamic";
export const metadata = { title: "Welcome · Baseline" };

/** First launch: choose a starting point. Google is optional; everything can be changed later in Settings. */
export default async function WelcomePage() {
  if (featureState(db()).configured) redirect("/");
  return (
    <Page>
      <LargeTitle eyebrow="Welcome" title="Baseline" />
      <p className="mb-5 px-1 text-[16px] text-ink-2">Your health, training and nutrition in one calm place, kept on your own device. How would you like to start?</p>
      <Onboarding />
    </Page>
  );
}
