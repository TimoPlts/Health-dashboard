/**
 * Settings on the phone. Same structure and design as src/app/settings/page.tsx; the parts that differ by platform:
 * Google sign-in in the browser (no server OAuth), "App" (version, updates, storage) instead of "Server", encrypted
 * backups to Files instead of backup files on the PC, and no password login (the iPhone's passcode protects it).
 */
import { db } from "@/server/db/client";
import { getSyncOverview } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { isSyncRunning } from "@/server/sync/run";
import { Personalize } from "@/ui/Personalize";
import { featureState } from "@/server/features";
import { Badge, Glass, LargeTitle, Page, Row, SectionHeader } from "@/ui/kit";
import { fmtRelative } from "@/ui/format";
import { SyncStatus } from "@/ui/SyncStatus";
import { DisconnectButton, HevyKeyForm, PrefsForm } from "@/app/settings/actions";
import { AppPanel, DataPanel, GoogleConnection, SyncDetails } from "../../shell/components/settings";

export const metadata = { title: "Settings · Baseline" };

const STREAM_LABELS: Record<string, string> = {
  "heart-rate": "Heart rate", "heart-rate-variability": "HRV samples", "oxygen-saturation": "SpO₂ samples",
  "respiratory-rate-sleep-summary": "Breathing rate during sleep", sleep: "Sleep sessions", exercise: "Exercise sessions", steps: "Steps",
  distance: "Distance", "active-energy-burned": "Active energy", "basal-energy-burned": "Resting energy", "active-zone-minutes": "Active Zone Minutes",
  "active-minutes": "Active minutes", "time-in-heart-rate-zone": "Time in heart-rate zones", "activity-level": "Activity level", "sedentary-period": "Sedentary periods",
  floors: "Floors", altitude: "Altitude", "swim-lengths-data": "Swim lengths",
  "daily-resting-heart-rate": "Resting heart rate", "daily-heart-rate-variability": "Nightly HRV", "daily-oxygen-saturation": "Nightly SpO₂",
  "daily-respiratory-rate": "Nightly breathing rate", "daily-sleep-temperature-derivations": "Skin temperature", "daily-vo2-max": "Cardio fitness (VO₂ max)",
  "daily-heart-rate-zones": "Personal heart-rate zones", "total-calories:daily-rollup": "Total energy (daily)", "calories-in-heart-rate-zone:daily-rollup": "Energy per heart-rate zone",
  "heart-rate:daily-rollup": "Daily heart-rate summary", weight: "Weight", "body-fat": "Body fat", height: "Height", "vo2-max": "VO₂ max samples", "run-vo2-max": "Running VO₂ max",
  "blood-glucose": "Blood glucose", "core-body-temperature": "Body temperature", workouts: "Workouts", exercise_templates: "Exercise templates",
};

function meta(key: string): string | null {
  try { return (db().$client.prepare("SELECT value FROM pwa_meta WHERE key = ?").pluck().get(key) as string | undefined) ?? null; } catch { return null; }
}

function StatusBadge({ status }: { status?: string | null }) {
  if (status === "connected") return <Badge tone="ok">Connected</Badge>;
  if (status === "reauth_required") return <Badge tone="warn">Reconnect</Badge>;
  if (status === "error") return <Badge tone="danger">Error</Badge>;
  return <Badge>Not connected</Badge>;
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const d = db();
  const o = getSyncOverview(d);
  const feat = featureState(d);
  const s = getSettings(d);
  const conn = (p: string) => o.connections.find((c) => c.provider === p);
  const google = conn("google"), hevy = conn("hevy");
  const errors = o.streams.filter((x) => x.lastError).length;
  const lastBackupAt = Number(meta("lastBackupAt")) || null;
  return (
    <Page>
      <LargeTitle back={{ href: "/", label: "Today" }} title="Settings" />
      {sp.welcome && <Glass className="mb-4 p-4 text-[14px]" as="div"><strong>Welcome to Baseline.</strong> Connect Google Health below to import your Fitbit Air data, or restore a backup or your Windows data under “Your data”.</Glass>}
      {sp.restored && <Glass className="mb-4 p-4 text-[14px] text-ok" as="div">Your data was restored.</Glass>}
      {sp.deleted && <Glass className="mb-4 p-4 text-[14px] text-ok" as="div">All Baseline data on this iPhone was deleted.</Glass>}

      <SectionHeader action={<SyncStatus variant="button" />}>Sync</SectionHeader>
      <Glass className="list overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 text-[15px]"><span className="font-semibold">Last successful sync</span><span className="text-ink-2">{fmtRelative(o.lastSuccess.google)}</span></div>
        <div className="flex items-center justify-between px-4 py-3 text-[15px]"><span className="font-semibold">When</span>
          <span className="text-ink-2">{isSyncRunning() ? "Running now" : s.autoSyncMinutes ? `While the app is open, every ${s.autoSyncMinutes} min` : "When you tap Sync"}</span></div>
        <div className="flex items-center justify-between px-4 py-3 text-[15px]"><span className="font-semibold">Data streams</span>
          <span>{errors ? <Badge tone="danger">{errors} with errors</Badge> : <Badge tone="ok">{o.streams.length} healthy</Badge>}</span></div>
        <SyncDetails backfillDays={Number(meta("backfillDays")) || 365} />
      </Glass>

      <SectionHeader>App</SectionHeader>
      <AppPanel />

      <div id="personalize" className="scroll-mt-4" />
      <SectionHeader>Personalize Baseline</SectionHeader>
      <Glass className="overflow-hidden" as="div"><Personalize mode={feat.mode} on={feat.on} /></Glass>

      <div id="personal" className="scroll-mt-4" />
      <SectionHeader>Personal</SectionHeader>
      <Glass className="overflow-hidden">
        <PrefsForm wakeMin={s.goals.wakeMin} sleepNeedMin={s.sleepNeedMin} hrMaxOverride={s.hrMaxOverride} autoSyncMinutes={s.autoSyncMinutes} googleHrMax={s.profileAge ? 220 - s.profileAge : null} />
      </Glass>
      <Glass className="list mt-3 overflow-hidden">
        <Row href="/goals" icon="check" tone="activity" title="Goals" subtitle="Daily and weekly targets" />
        <Row href="/journal" icon="calendar" tone="recovery" title="Journal" subtitle="Habits you log each day" />
      </Glass>

      <div id="connections" className="scroll-mt-4" />
      <SectionHeader>Connections</SectionHeader>
      <Glass className="list overflow-hidden">
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div><h3 className="text-[16px] font-semibold">Google Health</h3><p className="text-[13px] text-ink-3">Fitbit Air · heart, sleep, activity, vitals</p></div>
            <StatusBadge status={google?.status} />
          </div>
          {google?.lastError && google.status !== "connected" && <p className="mt-2 text-[13px] text-danger">{google.lastError}</p>}
          <GoogleConnection status={google?.status ?? null} scopes={google?.scopes ?? null} />
        </div>
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div><h3 className="text-[16px] font-semibold">Hevy <span className="align-middle"><Badge>Optional</Badge></span></h3><p className="text-[13px] text-ink-3">Exercises, sets and weights</p></div>
            <StatusBadge status={hevy?.status} />
          </div>
          {hevy?.lastError && <p className="mt-2 text-[13px] text-danger">{hevy.lastError}</p>}
          <p className="mt-2 text-[13px] text-ink-3">Not required. On the iPhone the key is stored in this app&apos;s storage (not the Keychain).</p>
          <div className="mt-3">{hevy?.status === "connected" ? <DisconnectButton provider="hevy" /> : <HevyKeyForm />}</div>
        </div>
      </Glass>

      <SectionHeader>Your data</SectionHeader>
      <DataPanel lastBackupAt={lastBackupAt} />

      <SectionHeader>Data streams</SectionHeader>
      <Glass className="list overflow-hidden">
        {o.streams.length === 0 ? <p className="p-4 text-[14px] text-ink-2">Nothing synced yet.</p> : o.streams.map((x) => (
          <div key={`${x.provider}:${x.stream}`} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold">{STREAM_LABELS[x.stream] ?? x.stream}</div>
              <div className="truncate text-[12px] text-ink-3">{x.provider === "google" ? "Google Health" : "Hevy"} · {x.rowsTotal.toLocaleString("en-GB")} rows · {fmtRelative(x.lastSuccessAt)}</div>
              {x.lastError && <div className="mt-0.5 line-clamp-2 text-[12px] text-danger">{x.lastError}</div>}
            </div>
            {x.lastError ? <Badge tone="danger">Error</Badge> : x.lastSuccessAt ? (x.rowsTotal ? <Badge tone="ok">OK</Badge> : <Badge>No data</Badge>) : <Badge>Pending</Badge>}
          </div>
        ))}
      </Glass>

      <SectionHeader>Privacy</SectionHeader>
      <Glass className="p-4 text-[13px] leading-relaxed text-ink-2">
        Your data lives only on this iPhone, in Baseline&apos;s own browser storage, protected by the iPhone&apos;s passcode. Google sign-in gives
        the app access for about an hour at a time; that access is kept in memory and never saved. Nothing is sent to analytics, advertising or
        AI services. Open Food Facts only receives the barcode or words you look up. Keep encrypted backups in Files: browser storage is not the
        only copy you should rely on.
      </Glass>
    </Page>
  );
}
