"use client";

import type { BarcodeKind } from "@/lib/nutrition/barcode";

/**
 * Barcode decoding for the web scanner. Uses the browser's native BarcodeDetector where it exists (Chrome/Edge on
 * desktop and Android), otherwise ZXing (@zxing/library, Apache-2.0, pure JavaScript, loaded only when the scanner
 * opens). Only retail formats are enabled: EAN-13, EAN-8, UPC-A, UPC-E. The future Capacitor app replaces this module
 * with a native scanner plugin behind the same `Decoder` interface.
 */
export interface Detected { text: string; kind: BarcodeKind }
export type Decoder = (img: ImageData | HTMLCanvasElement) => Promise<Detected | null>;

type NativeDetector = { detect(src: ImageBitmapSource): Promise<{ rawValue: string; format: string }[]> };
type NativeDetectorCtor = { new (o: { formats: string[] }): NativeDetector; getSupportedFormats?: () => Promise<string[]> };

const NATIVE_KIND: Record<string, BarcodeKind> = { ean_13: "ean13", ean_8: "ean8", upc_a: "upca", upc_e: "upce" };

async function nativeDecoder(): Promise<Decoder | null> {
  const Ctor = (globalThis as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const supported = (await Ctor.getSupportedFormats?.()) ?? [];
    const formats = Object.keys(NATIVE_KIND).filter((f) => supported.includes(f));
    if (!formats.includes("ean_13")) return null;
    const det = new Ctor({ formats });
    return async (img) => {
      const src = img instanceof ImageData ? await createImageBitmap(img) : img;
      const r = (await det.detect(src))[0];
      return r ? { text: r.rawValue, kind: NATIVE_KIND[r.format] ?? "ean13" } : null;
    };
  } catch {
    return null;
  }
}

async function zxingDecoder(): Promise<Decoder> {
  const Z = await import("@zxing/library");
  const reader = new Z.MultiFormatReader();
  const hints = new Map();
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  const KIND: Partial<Record<number, BarcodeKind>> = { [Z.BarcodeFormat.EAN_13]: "ean13", [Z.BarcodeFormat.EAN_8]: "ean8", [Z.BarcodeFormat.UPC_A]: "upca", [Z.BarcodeFormat.UPC_E]: "upce" };
  return async (img) => {
    const data = img instanceof ImageData ? img : img.getContext("2d")!.getImageData(0, 0, img.width, img.height);
    const { width: w, height: h, data: px } = data;
    const lum = new Uint8ClampedArray(w * h);
    for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (px[j]! * 77 + px[j + 1]! * 150 + px[j + 2]! * 29) >> 8;
    try {
      const r = reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, w, h))));
      return { text: r.getText(), kind: KIND[r.getBarcodeFormat()] ?? "ean13" };
    } catch {
      return null; // NotFound / checksum / format errors: nothing readable in this frame
    } finally {
      reader.reset();
    }
  };
}

export async function createDecoder(): Promise<Decoder> {
  return (await nativeDecoder()) ?? (await zxingDecoder());
}

/** Decode a still photo (fallback when live camera is not available, e.g. without HTTPS). */
export async function decodeFile(file: File, decoder: Decoder): Promise<Detected | null> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return decoder(c);
}
