"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { parseBarcode, type BarcodeKind } from "@/lib/nutrition/barcode";
import { createDecoder, decodeFile, type Decoder } from "./decode";
import { Icon } from "../icons";
import { cx } from "../kit";

type CamState = "starting" | "scanning" | "paused" | "denied" | "unavailable" | "insecure" | "error";

/**
 * Live barcode scanner: rear camera, scanning window, torch where the camera supports it, and two fallbacks that
 * always work (type the number, or take a photo of the barcode). A code is accepted only when the same valid GTIN is
 * read twice in a row (no misreads) and then the scanner pauses, so one product is never logged twice by accident.
 * The camera is stopped when the scanner closes, the tab is hidden, or a code is accepted.
 */
export function BarcodeScanner({ onCode, busy }: { onCode: (code: string, kind: BarcodeKind) => void; busy?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const decoder = useRef<Decoder | null>(null);
  const [state, setState] = useState<CamState>("starting");
  const [torch, setTorch] = useState<{ supported: boolean; on: boolean }>({ supported: false, on: false });
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);
  const [session, setSession] = useState(0);
  const reduce = useReducedMotion();
  const cb = useRef(onCode);
  useEffect(() => { cb.current = onCode; }, [onCode]);

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  };

  useEffect(() => {
    let cancelled = false, raf = 0, last = 0, lastCode = "", hits = 0;
    const start = async () => {
      if (!window.isSecureContext) { setState("insecure"); return; }
      if (!navigator.mediaDevices?.getUserMedia) { setState("unavailable"); return; }
      try {
        decoder.current ??= await createDecoder();
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        const track = s.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
        setTorch({ supported: Boolean(caps.torch), on: false });
        const v = video.current!;
        v.srcObject = s;
        await v.play().catch(() => {});
        setState("scanning");
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const tick = async (t: number) => {
          if (cancelled) return;
          if (t - last > 140 && v.readyState >= 2 && v.videoWidth) {
            last = t;
            // Decode only the scanning window (centre band), which is faster and ignores barcodes at the edges.
            const w = v.videoWidth, h = v.videoHeight, cw = Math.round(w * 0.8), ch = Math.round(h * 0.4);
            canvas.width = cw; canvas.height = ch;
            ctx.drawImage(v, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
            const r = await decoder.current!(ctx.getImageData(0, 0, cw, ch)).catch(() => null);
            const b = r ? parseBarcode(r.text, r.kind) : null;
            if (b) {
              hits = b.code === lastCode ? hits + 1 : 1;
              lastCode = b.code;
              if (hits >= 2) {
                navigator.vibrate?.(30);
                setState("paused");
                stop();
                cb.current(b.code, r!.kind);
                return;
              }
            }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (e) {
        const name = (e as { name?: string }).name;
        setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "unavailable" : "error");
      }
    };
    void start();
    const onHide = () => { if (document.hidden) { cancelled = true; cancelAnimationFrame(raf); stop(); setState("paused"); } };
    document.addEventListener("visibilitychange", onHide);
    return () => { cancelled = true; cancelAnimationFrame(raf); stop(); document.removeEventListener("visibilitychange", onHide); };
  }, [session]);

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try { await track.applyConstraints({ advanced: [{ torch: !torch.on } as MediaTrackConstraintSet] }); setTorch((x) => ({ ...x, on: !x.on })); } catch { setTorch({ supported: false, on: false }); }
  };

  const submitManual = () => {
    const b = parseBarcode(manual);
    if (!b) { setManualError("Not a valid barcode. Check the digits (EAN-13, EAN-8 or UPC)."); return; }
    setManualError(null); stop(); setState("paused");
    onCode(b.code, b.kind);
  };

  const onPhoto = async (f: File | undefined) => {
    if (!f) return;
    setPhotoMsg("Reading the photo…");
    try {
      decoder.current ??= await createDecoder();
      const r = await decodeFile(f, decoder.current);
      const b = r ? parseBarcode(r.text, r.kind) : null;
      if (!b) { setPhotoMsg("No barcode found in the photo. Hold the phone closer, keep it sharp, or type the number."); return; }
      setPhotoMsg(null); stop(); setState("paused");
      onCode(b.code, b.kind);
    } catch { setPhotoMsg("The photo could not be read."); }
  };

  const message: Partial<Record<CamState, string>> = {
    starting: "Starting the camera…",
    denied: "Camera access is blocked. Allow the camera for this site in your browser settings, or use a photo or the number below.",
    unavailable: "No camera is available here. Take a photo of the barcode or type its number.",
    insecure: "Live scanning needs a secure (HTTPS) connection, which Baseline gets through Tailscale HTTPS. Until then, take a photo of the barcode or type its number.",
    error: "The camera could not be started. Try again, take a photo, or type the number.",
  };
  const live = state === "scanning" || state === "starting";

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[22px] bg-black">
        <video ref={video} muted playsInline aria-label="Camera preview" className={cx("absolute inset-0 size-full object-cover", !live && "opacity-30")} />
        {/* Scanning window: the decoder reads only this band. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="relative h-[40%] w-[80%] rounded-[16px] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] ring-2 ring-white/85">
            {state === "scanning" && !reduce && <div className="scanline absolute inset-x-3 h-0.5 rounded-full bg-[var(--food)] shadow-[0_0_12px_var(--food)]" />}
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 p-3">
          <span className="rounded-full bg-black/55 px-3 py-1.5 text-[12px] font-semibold text-white" aria-live="polite">
            {busy ? "Looking up…" : state === "scanning" ? "Point at the barcode" : state === "paused" ? "Scanner paused" : state === "starting" ? "Starting…" : "Camera off"}
          </span>
          <span className="flex gap-2">
            {torch.supported && state === "scanning" && (
              <button type="button" onClick={toggleTorch} aria-pressed={torch.on} aria-label={torch.on ? "Turn torch off" : "Turn torch on"} className={cx("pressable grid size-10 place-items-center rounded-full", torch.on ? "bg-white text-black" : "bg-black/55 text-white")}>
                <Icon name="flash" size={18} strokeWidth={2.2} />
              </button>
            )}
            {(state === "paused" || state === "error") && !busy && (
              <button type="button" onClick={() => { setState("starting"); setSession((n) => n + 1); }} className="pressable rounded-full bg-white px-3.5 py-2 text-[13px] font-semibold text-black">Scan again</button>
            )}
          </span>
        </div>
      </div>
      {message[state] && state !== "starting" && <p role="status" className="text-[13px] leading-snug text-ink-2">{message[state]}</p>}

      <div className="flex gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-[14px] bg-[var(--fill-2)] px-3">
          <Icon name="barcode" size={18} className="shrink-0 text-ink-3" />
          <input inputMode="numeric" autoComplete="off" enterKeyHint="search" aria-label="Barcode number" placeholder="Type the barcode number" value={manual}
            onChange={(e) => { setManual(e.target.value.replace(/[^\d\s-]/g, "")); setManualError(null); }} onKeyDown={(e) => e.key === "Enter" && submitManual()}
            className="num h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
        </label>
        <button type="button" disabled={!manual.trim() || busy} onClick={submitManual} className="pressable h-11 rounded-full bg-tint px-4 text-[14px] font-semibold text-on-tint disabled:opacity-40">Look up</button>
      </div>
      {manualError && <p role="alert" className="text-[13px] font-semibold text-[color-mix(in_oklab,var(--danger)_80%,var(--ink))]">{manualError}</p>}
      <label className="pressable inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--fill-2)] text-[14px] font-semibold">
        <Icon name="camera" size={18} /> Take a photo of the barcode
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {photoMsg && <p role="status" className="text-[13px] text-ink-2">{photoMsg}</p>}
    </div>
  );
}
