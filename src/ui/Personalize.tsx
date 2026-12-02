"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FEATURE_INFO, FEATURE_KEYS, PRESETS, type FeatureFlags, type FeatureKey, type Mode } from "@/lib/features";
import { Icon } from "./icons";
import { cx } from "./kit";

async function save(body: unknown): Promise<{ mode: Mode; on: FeatureFlags } | null> {
  const r = await fetch("/api/features", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return r && r.ok ? r.json() : null;
}
const PRESET_ORDER = ["health", "nutrition", "lifestyle"] as const;

/** Settings → Personalize Baseline: a starting point, then individual parts. Hiding never deletes data. */
export function Personalize({ mode, on }: { mode: Mode; on: FeatureFlags }) {
  const router = useRouter();
  const [state, setState] = useState({ mode, on });
  const [busy, setBusy] = useState(false);
  const apply = async (body: unknown) => {
    setBusy(true);
    const r = await save(body);
    setBusy(false);
    if (r) { setState({ mode: r.mode, on: r.on }); router.refresh(); }
  };
  return (
    <div className="flex flex-col gap-3 p-4">
      <div role="radiogroup" aria-label="Starting point" className="grid gap-2">
        {PRESET_ORDER.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={state.mode === m} disabled={busy} onClick={() => void apply({ mode: m })}
            className={cx("pressable rounded-[16px] px-3.5 py-2.5 text-left", state.mode === m ? "bg-[var(--fill-2)] ring-1 ring-[var(--glass-rim-hi)]" : "bg-[var(--fill)]")}>
            <span className="flex items-center justify-between gap-2 text-[15px] font-semibold">{PRESETS[m].label}{state.mode === m && <Icon name="check" size={17} strokeWidth={2.4} />}</span>
            <span className="block text-[12.5px] text-ink-3">{PRESETS[m].detail}</span>
          </button>
        ))}
        {state.mode === "custom" && <p className="px-1 text-[12.5px] text-ink-3">Custom: your own selection below.</p>}
      </div>
      <ul className="list overflow-hidden rounded-[16px] bg-[var(--fill)]">
        {FEATURE_KEYS.map((k: FeatureKey) => {
          const blocked = k === "routines" && !state.on.nutrition;
          return (
            <li key={k} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <span className="min-w-0"><span className="block text-[15px] font-semibold">{FEATURE_INFO[k].label}</span>
                <span className="block text-[12px] text-ink-3">{blocked ? "Turn on Nutrition first: routines apply foods." : FEATURE_INFO[k].detail}</span></span>
              <button type="button" role="switch" aria-checked={state.on[k]} aria-label={FEATURE_INFO[k].label} disabled={busy || blocked}
                onClick={() => void apply({ on: { [k]: !state.on[k] } })}
                className={cx("relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors disabled:opacity-40", state.on[k] ? "bg-[var(--ok)]" : "bg-[var(--fill-2)]")}>
                <span className={cx("absolute top-[2px] size-[27px] rounded-full bg-white shadow transition-transform", state.on[k] ? "translate-x-[22px]" : "translate-x-[2px]")} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-[12px] text-ink-3">Turning something off only hides it. Your data stays, and turning it back on shows everything again.</p>
    </div>
  );
}

/** On a turned-off page: one tap turns that part back on. */
export function TurnOnButton({ feature }: { feature: FeatureKey }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy} className="pressable h-11 rounded-full bg-ink px-5 text-[15px] font-semibold text-[var(--bg)] disabled:opacity-50"
      onClick={async () => { setBusy(true); const on: Partial<FeatureFlags> = { [feature]: true }; if (feature === "routines") on.nutrition = true; if (await save({ on })) router.refresh(); setBusy(false); }}>
      Turn on {FEATURE_INFO[feature].label}
    </button>
  );
}

/** First launch: pick a starting point (changeable later); Google is optional. */
export function Onboarding() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<null | (typeof PRESET_ORDER)[number]>(null);
  const choose = async (m: (typeof PRESET_ORDER)[number]) => {
    setBusy(true);
    const r = await save({ mode: m });
    setBusy(false);
    if (!r) return;
    if (r.on.wearable) setChosen(m); else router.push("/");
  };
  if (chosen) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-[15px] text-ink-2">Connect Google Health now to import your wearable&apos;s data, or do it later in Settings. Everything else works without it.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="pressable h-11 rounded-full bg-ink px-5 text-[15px] font-semibold text-[var(--bg)]" onClick={() => router.push("/settings#connections")}>Connect Google Health</button>
          <button type="button" className="pressable h-11 rounded-full bg-[var(--fill-2)] px-5 text-[15px] font-semibold" onClick={() => router.push("/")}>Later</button>
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      {PRESET_ORDER.map((m) => (
        <button key={m} type="button" disabled={busy} onClick={() => void choose(m)}
          className="glass pressable rounded-[22px] p-4 text-left">
          <span className="block text-[18px] font-bold tracking-[-0.01em]">{PRESETS[m].label}</span>
          <span className="mt-1 block text-[14px] text-ink-2">{PRESETS[m].detail}</span>
        </button>
      ))}
      <p className="px-1 text-[13px] text-ink-3">You can change this any time in Settings → Personalize Baseline. Your data always stays on your device.</p>
    </div>
  );
}
