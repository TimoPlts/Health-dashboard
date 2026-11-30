/**
 * Builds the offline generic food library (src/lib/nutrition/reference/ciqual.json) from the ANSES CIQUAL XML release
 * and the curated selection (selection.ts). Values are copied unchanged; nothing is estimated or filled in.
 *   npx tsx scripts/food-reference/build.ts <folder with alim.xml, compo.xml, const.xml>
 * Procedure, licence and checksums: docs/FOOD_REFERENCE.md. The XML files are not committed.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SELECTION } from "./selection";

const dir = process.argv[2];
if (!dir) throw new Error("usage: build.ts <folder with the CIQUAL XML files>");

const entities = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
/** The CIQUAL XML files are flat: <TABLE><REC><field> value </field>…</REC>…</TABLE>. */
function records(file: string, tag: string): Record<string, string>[] {
  const xml = readFileSync(path.join(dir!, file), "utf8");
  const out: Record<string, string>[] = [];
  for (const m of xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))) {
    const r: Record<string, string> = {};
    for (const f of m[1]!.matchAll(/<(\w+)(?:\s+missing="[^"]*")?\s*(?:\/>|>([\s\S]*?)<\/\1>)/g)) r[f[1]!] = entities((f[2] ?? "").trim());
    out.push(r);
  }
  return out;
}
const sha = (file: string) => createHash("sha256").update(readFileSync(path.join(dir, file))).digest("hex");

/** Core nutrients (the diary's eight) and the micronutrients shown on a food's detail. CIQUAL constituent codes. */
const CORE = { kcal: "328", protein: "25000", carbs: "31000", fat: "40000", satFat: "40302", sugars: "32000", fibre: "34100", salt: "10004" } as const;
const MICRO = {
  sodium: ["10110", "mg"], potassium: ["10190", "mg"], calcium: ["10200", "mg"], magnesium: ["10120", "mg"], iron: ["10260", "mg"], zinc: ["10300", "mg"],
  vitaminC: ["55100", "mg"], vitaminD: ["52100", "µg"], vitaminB12: ["56600", "µg"], folate: ["56700", "µg"], cholesterol: ["75100", "mg"], water: ["400", "g"],
} as const;

/**
 * CIQUAL value strings: "12,5" → 12.5; "-" (not analysed) → null (unknown, never 0); "traces" and "< 0,5" (below the
 * limit of quantification) → 0 with a marker, so totals are not left unknown for a negligible amount but the display
 * can still say "traces" / "< 0.5".
 */
function parse(v: string | undefined): { value: number | null; below?: string } {
  if (v === undefined || v === "" || v === "-") return { value: null };
  if (v === "traces") return { value: 0, below: "traces" };
  const lt = /^<\s*([\d,]+)$/.exec(v);
  if (lt) return { value: 0, below: `< ${lt[1]!.replace(",", ".")}` };
  const n = Number(v.replace(",", "."));
  if (!Number.isFinite(n)) throw new Error(`unexpected CIQUAL value "${v}"`);
  return { value: n };
}

const alim = new Map(records("alim.xml", "ALIM").map((r) => [Number(r.alim_code), r]));
const compo = new Map<number, Map<string, string>>();
for (const r of records("compo.xml", "COMPO")) {
  const code = Number(r.alim_code);
  if (!compo.has(code)) compo.set(code, new Map());
  compo.get(code)!.set(r.const_code!, r.teneur!);
}

const seen = new Set<number>();
const foods = SELECTION.map((s) => {
  if (seen.has(s.code)) throw new Error(`duplicate CIQUAL code ${s.code}`);
  seen.add(s.code);
  const a = alim.get(s.code), c = compo.get(s.code);
  if (!a || !c) throw new Error(`CIQUAL code ${s.code} (${s.nl}) not in this release`);
  const nutrients: Record<string, number | null> = {};
  const below: Record<string, string> = {};
  for (const [k, code] of Object.entries(CORE)) { const v = parse(c.get(code)); nutrients[k] = v.value; if (v.below) below[k] = v.below; }
  const micro: Record<string, number> = {};
  for (const [k, [code]] of Object.entries(MICRO)) { const v = parse(c.get(code)); if (v.value !== null && !v.below) micro[k] = v.value; }
  return {
    code: s.code, cat: s.cat, nl: s.nl, fr: a.alim_nom_fr!, en: a.alim_nom_eng!, aliases: s.aliases ?? [],
    nutrients, ...(Object.keys(below).length ? { below } : {}), micro,
  };
});

const out = {
  source: {
    name: "ANSES-CIQUAL French food composition table", version: "2025", released: "2025-11-19",
    doi: "10.57745/RDMHWY", url: "https://ciqual.anses.fr/", licence: "Licence Ouverte / Open Licence 2.0 (Etalab)",
    attribution: "Anses. 2025. Ciqual French food composition table. https://ciqual.anses.fr/ (doi:10.57745/RDMHWY). Selection and Dutch names by Baseline; values unchanged.",
    basis: "per 100 g of edible portion", microUnits: Object.fromEntries(Object.entries(MICRO).map(([k, [, u]]) => [k, u])),
    files: { "alim.xml": sha("alim.xml"), "compo.xml": sha("compo.xml"), "const.xml": sha("const.xml") },
  },
  foods,
};
const target = path.resolve("src/lib/nutrition/reference/ciqual.json");
writeFileSync(target, JSON.stringify(out) + "\n");
const missing = foods.filter((f) => f.nutrients.kcal === null || f.nutrients.protein === null || f.nutrients.carbs === null || f.nutrients.fat === null);
console.log(`${foods.length} foods → ${target} (${Math.round(JSON.stringify(out).length / 1024)} KB)`);
console.log(`without kcal or a macro: ${missing.length}${missing.length ? ` (${missing.map((f) => `${f.code} ${f.nl}`).join("; ")})` : ""}`);
