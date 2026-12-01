/**
 * Food provider and barcode scanner, reusing Baseline's own modules unchanged:
 *  - src/server/food/off-client.ts (Open Food Facts client: limits, timeouts, normalisation; plain TypeScript with an
 *    injectable fetch). In the browser the identifying "User-Agent" cannot be set, so it is sent as "X-User-Agent",
 *    which Open Food Facts accepts for browser apps (listed in its CORS Access-Control-Allow-Headers). No cookies, no
 *    referrer, only the barcode leaves the device.
 *  - src/ui/food/decode.ts (native BarcodeDetector where available, otherwise ZXing; EAN-13, EAN-8, UPC-A, UPC-E).
 *  - src/lib/nutrition/barcode.ts (check digits, UPC-E expansion) for typed-in codes.
 */
import { createOffProvider, type LookupResult } from "../../src/server/food/off-client";
import { createDecoder, decodeFile, type Decoder, type Detected } from "../../src/ui/food/decode";
import { parseBarcode } from "../../src/lib/nutrition/barcode";

declare const APP_VERSION: string;

const browserFetch: typeof fetch = (input, init) => {
  const h = new Headers(init?.headers);
  const ua = h.get("user-agent");
  h.delete("user-agent");
  if (ua) h.set("x-user-agent", ua.replace("self-hosted personal app", "personal web app"));
  return fetch(input, { ...init, headers: h, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
};
const provider = createOffProvider({ version: `${APP_VERSION.split("-")[0]}-pwa`, fetchImpl: browserFetch });

export async function lookup(code: string): Promise<LookupResult | { status: "error"; error: "offline" }> {
  if (!navigator.onLine) return { status: "error", error: "offline" };
  return provider.lookup(code);
}
export { parseBarcode };

let decoder: Promise<Decoder> | null = null;
const getDecoder = () => (decoder ??= createDecoder());
export const decoderKind = () => ((globalThis as { BarcodeDetector?: unknown }).BarcodeDetector ? "native BarcodeDetector (if it supports EAN-13), else ZXing" : "ZXing (no native BarcodeDetector)");

export async function decodePhoto(file: File): Promise<Detected | null> { return decodeFile(file, await getDecoder()); }

/**
 * Live camera scan. Rear camera, frames decoded every 150 ms from the centre of the picture. Resolves on the first
 * code, on cancel, or after 60 s; the camera is always switched off before it resolves.
 */
export function scanLive(video: HTMLVideoElement, signal: AbortSignal): Promise<{ result: Detected | null; error?: string; settings?: string }> {
  return new Promise((resolve) => {
    let stream: MediaStream | null = null;
    let done = false;
    const stop = (r: { result: Detected | null; error?: string; settings?: string }) => {
      if (done) return; done = true;
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      resolve(r);
    };
    signal.addEventListener("abort", () => stop({ result: null, error: "Cancelled" }));
    const timeout = setTimeout(() => stop({ result: null, error: "No code found within 60 s" }), 60_000);
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        clearTimeout(timeout);
        stop({ result: null, error: (e as DOMException).name === "NotAllowedError" ? "Camera permission was refused." : `Camera unavailable: ${(e as Error).message}` });
        return;
      }
      if (done) { stream.getTracks().forEach((t) => t.stop()); return; }
      const s = stream.getVideoTracks()[0]?.getSettings();
      const settings = s ? `${s.width}×${s.height}${s.facingMode ? ` · ${s.facingMode}` : ""}` : "";
      video.srcObject = stream;
      video.setAttribute("playsinline", ""); video.muted = true;
      await video.play().catch(() => undefined);
      const dec = await getDecoder();
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const tick = async () => {
        if (done) return;
        const w = video.videoWidth, h = video.videoHeight;
        if (w && h) {
          const cw = Math.round(w * 0.8), ch = Math.round(h * 0.5);
          canvas.width = cw; canvas.height = ch;
          ctx.drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
          const r = await dec(ctx.getImageData(0, 0, cw, ch)).catch(() => null);
          if (r && parseBarcode(r.text, r.kind)) { clearTimeout(timeout); stop({ result: r, settings }); return; }
        }
        setTimeout(() => void tick(), 150);
      };
      void tick();
    })();
  });
}
