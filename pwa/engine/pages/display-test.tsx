/**
 * Display test (phone only, rc.4): the same header as every page (eyebrow + title + back label) above a list of
 * rendering switches. Turn one on, look at the header here and on Today, note the result, turn it off again.
 */
import { Glass, LargeTitle, Page } from "@/ui/kit";
import { DisplayDiag } from "../../shell/components/DisplayDiag";

export const metadata = { title: "Display test · Baseline" };

export default async function DisplayTestPage() {
  return (
    <Page>
      <LargeTitle back={{ href: "/settings", label: "Settings" }} eyebrow="Wednesday 2 December" title="Display test" />
      <Glass className="mb-4 p-4 text-[14px] text-ink-2" as="div">
        Look at <strong>“‹ Settings”</strong> and the date above the title. Turn on <strong>one</strong> switch, check whether that top text is
        sharp (here and on Today), then turn it off before trying the next. Tell me which switch makes it sharp. Settings stay on this iPhone only.
      </Glass>
      <DisplayDiag />
    </Page>
  );
}
