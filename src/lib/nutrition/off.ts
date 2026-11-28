/**
 * Open Food Facts product records → Baseline's provider-neutral product (off-normalise@1). Pure: no network, no Node
 * APIs, so the same code runs on the server today and on the device in the iOS app.
 *
 * Everything from the provider is untrusted: strings are cleaned and capped, numbers must be finite and plausible,
 * image URLs are accepted only from Open Food Facts' own image host and are never shown directly (the server fetches
 * and serves them, so the phone makes no third-party request). Missing values stay null.
 *
 * Data: Open Food Facts, Open Database Licence 1.0; product images CC BY-SA 3.0 (attribution shown in the app).
 */
import { EMPTY_NUTRIENTS, KJ_PER_KCAL, MAX_PER_100, NUTRIENT_KEYS, nutrientProblems, type NutrientKey, type NutrientProblem, type Nutrients } from "./nutrients";

export const OFF_NORMALISE_VERSION = "off-normalise@1";
export const OFF_FIELDS = [
  "code", "product_name", "product_name_nl", "product_name_fr", "product_name_en", "generic_name", "brands", "quantity",
  "product_quantity", "product_quantity_unit", "serving_size", "serving_quantity", "serving_quantity_unit", "nutriments",
  "nutrition_data_per", "image_front_small_url", "image_front_url", "last_modified_t", "countries_tags", "stores", "categories_tags",
].join(",");

export interface Serving { label: string; amount: number }
export interface ExternalProduct {
  provider: "off";
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  basis: "100g" | "100ml";
  nutrients: Nutrients;
  /** Energy was given only in kJ and converted (÷ 4.184). */
  energyFromKj: boolean;
  servings: Serving[];
  imageUrl: string | null;
  lastModifiedMs: number | null;
  countries: string[];
  stores: string | null;
  /** Plausibility warnings (see nutrientProblems); values are kept as provided. */
  problems: NutrientProblem[];
}

// Control characters, zero-width and bidirectional override characters are removed (they can disguise text).
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;
export function cleanText(v: unknown, max = 120): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(UNSAFE_CHARS, "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
};

const OFF_NUTRIENT: Record<Exclude<NutrientKey, "kcal">, string> = {
  protein: "proteins", carbs: "carbohydrates", fat: "fat", satFat: "saturated-fat", sugars: "sugars", fibre: "fiber", salt: "salt",
};

/** Only Open Food Facts' image host over HTTPS, with a plain path (no credentials, ports or query tricks). */
export function safeImageUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 300) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    if (u.hostname !== "images.openfoodfacts.org" && u.hostname !== "static.openfoodfacts.org") return null;
    if (!/^\/images\/products\/[\w/.-]+\.(jpg|jpeg|png|webp)$/i.test(u.pathname)) return null;
    return `https://${u.hostname}${u.pathname}`;
  } catch { return null; }
}

const LIQUID = /(\d|\b)(ml|cl|dl|l|litre|liter)\b/i;

export type OffResult = { ok: true; product: ExternalProduct } | { ok: false; reason: "not_found" | "invalid" };

/** Normalise one response of GET /api/v2/product/{code}.json. */
export function normaliseOff(json: unknown, requestedCode: string): OffResult {
  if (!json || typeof json !== "object") return { ok: false, reason: "invalid" };
  const j = json as { status?: unknown; product?: unknown };
  if (j.status !== 1 || !j.product || typeof j.product !== "object") return { ok: false, reason: "not_found" };
  const p = j.product as Record<string, unknown>;
  const n = (p.nutriments && typeof p.nutriments === "object" ? p.nutriments : {}) as Record<string, unknown>;

  const nutrients: Nutrients = { ...EMPTY_NUTRIENTS };
  for (const [k, offKey] of Object.entries(OFF_NUTRIENT) as [Exclude<NutrientKey, "kcal">, string][]) {
    const v = num(n[`${offKey}_100g`]);
    nutrients[k] = v !== null && v >= 0 && v <= MAX_PER_100[k] ? v : null;
  }
  let energyFromKj = false;
  const kcal = num(n["energy-kcal_100g"]);
  if (kcal !== null && kcal >= 0 && kcal <= MAX_PER_100.kcal) nutrients.kcal = kcal;
  else {
    const kj = num(n["energy-kj_100g"]) ?? (n["energy_unit"] === "kJ" || n["energy_unit"] === undefined ? num(n["energy_100g"]) : null);
    if (kj !== null && kj >= 0 && kj / KJ_PER_KCAL <= MAX_PER_100.kcal) { nutrients.kcal = kj / KJ_PER_KCAL; energyFromKj = true; }
  }

  const quantity = cleanText(p.quantity, 40);
  const qUnit = typeof p.product_quantity_unit === "string" ? p.product_quantity_unit.toLowerCase() : "";
  const basis = qUnit === "ml" || (qUnit === "" && quantity !== null && LIQUID.test(quantity)) ? "100ml" : "100g";

  const servings: Serving[] = [];
  const sq = num(p.serving_quantity);
  const sUnit = typeof p.serving_quantity_unit === "string" ? p.serving_quantity_unit.toLowerCase() : null;
  const sameUnit = sUnit === null || (basis === "100ml" ? sUnit === "ml" : sUnit === "g");
  if (sq !== null && sq > 0 && sq <= 2000 && sameUnit) servings.push({ label: cleanText(p.serving_size, 40) ?? `${sq} ${basis === "100ml" ? "ml" : "g"}`, amount: sq });

  const name = cleanText(p.product_name) ?? cleanText(p.product_name_nl) ?? cleanText(p.product_name_fr) ?? cleanText(p.product_name_en) ?? cleanText(p.generic_name);
  const brand = cleanText(typeof p.brands === "string" ? p.brands.split(",")[0] : null, 60);
  const lm = num(p.last_modified_t);
  const code = typeof p.code === "string" && /^\d{8,14}$/.test(p.code) ? p.code : requestedCode;
  const countries = Array.isArray(p.countries_tags) ? p.countries_tags.filter((c): c is string => typeof c === "string" && /^[a-z]{2}:[\w-]{1,40}$/.test(c)).slice(0, 30) : [];
  // A product without a name and without any nutrient is an empty stub: treat as not found so you are asked to enter it.
  if (!name && NUTRIENT_KEYS.every((k) => nutrients[k] === null)) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    product: {
      provider: "off", code, name: name ?? "Unnamed product", brand, quantity, basis, nutrients, energyFromKj, servings,
      imageUrl: safeImageUrl(p.image_front_small_url) ?? safeImageUrl(p.image_front_url),
      lastModifiedMs: lm !== null && lm > 0 ? lm * 1000 : null,
      countries, stores: cleanText(p.stores, 80), problems: nutrientProblems(nutrients),
    },
  };
}

export interface OffSearchHit { code: string; name: string; brand: string | null; quantity: string | null }

/** Normalise a Search-a-licious response (search.openfoodfacts.org/search). Only identifiers and names are used; details come from the product endpoint. */
export function normaliseOffSearch(json: unknown, max = 20): OffSearchHit[] {
  if (!json || typeof json !== "object" || !Array.isArray((json as { hits?: unknown }).hits)) return [];
  const out: OffSearchHit[] = [];
  for (const h of (json as { hits: unknown[] }).hits) {
    if (!h || typeof h !== "object") continue;
    const r = h as Record<string, unknown>;
    if (typeof r.code !== "string" || !/^\d{8,14}$/.test(r.code)) continue;
    const name = cleanText(r.product_name);
    if (!name) continue;
    const brands = Array.isArray(r.brands) ? r.brands[0] : typeof r.brands === "string" ? r.brands.split(",")[0] : null;
    out.push({ code: r.code, name, brand: cleanText(typeof brands === "string" ? brands.replace(/^[a-z]{2}:/, "") : null, 60), quantity: cleanText(r.quantity, 40) });
    if (out.length >= max) break;
  }
  return out;
}
