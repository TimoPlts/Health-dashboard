/**
 * Display test (rc.4; rc.6: opaque status bar by default, fine offset): switchable rendering variants to find, on the physical iPhone, why the first line of text at
 * the top looks blurred. Each variant isolates one layer of the rendering pipeline. Stored on this device only, and
 * applied as classes on <html> at startup (styles in pwa/shell/app.css). No data, no new functionality.
 */
export const DIAG_VARIANTS = [
  { id: "ruler", label: "Ruler at the top", detail: "Fixed labels every 10 px from the top edge. Tell me the first number that is sharp." },
  { id: "noglass", label: "Glass blur off", detail: "No backdrop-filter anywhere (cards, pills, tab bar)." },
  { id: "noambient", label: "Ambient light off", detail: "Removes the fixed coloured background layer." },
  { id: "noscrim", label: "Status-bar backing off", detail: "Removes the strip added in rc.3 behind the status bar." },
  { id: "opaquetop", label: "Opaque status-bar area", detail: "A fully solid band behind the status bar (simulates an opaque bar)." },
  { id: "norise", label: "Entrance animations off", detail: "Cards appear without the fade-and-rise animation." },
  { id: "novt", label: "Page transitions off", detail: "No animated view transitions between pages." },
  { id: "smooth", label: "Font smoothing", detail: "Antialiased text rendering with optimized legibility." },
  { id: "notabbar", label: "Tab bar hidden", detail: "Removes the fixed bottom navigation layer." },
  { id: "translucent", label: "Status bar: translucent (rc.5)", detail: "The old see-through status bar, for comparison. Close Baseline completely and reopen it; the readout above shows whether iOS applied it." },
] as const;
export type DiagId = (typeof DIAG_VARIANTS)[number]["id"];
const KEY = "baseline.displayDiag";

export function readDiag(): DiagId[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => DIAG_VARIANTS.some((d) => d.id === x)) : []; } catch { return []; }
}
export function applyDiag(on: DiagId[]) {
  const html = document.documentElement;
  for (const d of DIAG_VARIANTS) html.classList.toggle(`dx-${d.id}`, on.includes(d.id));
  const meta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (meta) meta.content = on.includes("translucent") ? "black-translucent" : "default"; // rc.6: default (opaque)
}

/** rc.6: extra space above the first header line, in 2 px steps, to find the smallest offset that is sharp. */
const OFFSET_KEY = "baseline.displayDiag.offset";
export const OFFSET_MAX = 48;
export function readOffset(): number {
  try { const n = Number(localStorage.getItem(OFFSET_KEY) ?? 0); return Number.isFinite(n) ? Math.min(OFFSET_MAX, Math.max(0, Math.round(n / 2) * 2)) : 0; } catch { return 0; }
}
export function applyOffset(px: number) {
  if (px) document.documentElement.style.setProperty("--dx-top", `${px}px`);
  else document.documentElement.style.removeProperty("--dx-top");
}
export function saveOffset(px: number) {
  try { if (px) localStorage.setItem(OFFSET_KEY, String(px)); else localStorage.removeItem(OFFSET_KEY); } catch { /* private mode */ }
  applyOffset(px);
}
export function saveDiag(on: DiagId[]) {
  try { if (on.length) localStorage.setItem(KEY, JSON.stringify(on)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  applyDiag(on);
}
