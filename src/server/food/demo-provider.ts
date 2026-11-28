import { checkDigit } from "@/lib/nutrition/barcode";
import { EMPTY_NUTRIENTS, nutrientProblems, type Nutrients } from "@/lib/nutrition/nutrients";
import type { ExternalProduct } from "@/lib/nutrition/off";
import type { FoodProvider } from "./off-client";

/**
 * Fictional product provider for demo mode, E2E tests and screenshots. Never contacts a network. Barcodes use the
 * unassigned GS1 company prefix 0000000 so they cannot match a real product. Brands and values are invented.
 */
const code = (n: number) => { const body = `0${String(n).padStart(11, "0")}`; return `${body}${checkDigit(body)}`; };
export const DEMO_CODES = { skyr: code(101), oats: code(102), chicken: code(103), bread: code(104), bar: code(105), cola: code(106), granola: code(107), water: code(108), missing: code(901), down: code(902) };

const n = (v: Partial<Nutrients>): Nutrients => ({ ...EMPTY_NUTRIENTS, ...v });
const P = (c: string, name: string, brand: string, basis: "100g" | "100ml", nut: Nutrients, servings: { label: string; amount: number }[], extra: Partial<ExternalProduct> = {}): ExternalProduct => ({
  provider: "off", code: c, name, brand, quantity: null, basis, nutrients: nut, energyFromKj: false, servings, imageUrl: null,
  lastModifiedMs: Date.parse("2026-10-01T00:00:00Z"), countries: ["en:belgium"], stores: "Demo Market", problems: nutrientProblems(nut), ...extra,
});

export const DEMO_PRODUCTS: ExternalProduct[] = [
  P(DEMO_CODES.skyr, "Skyr natural", "Fictional Dairy", "100g", n({ kcal: 63, protein: 11, carbs: 4, fat: 0.2, satFat: 0.1, sugars: 4, fibre: 0, salt: 0.1 }), [{ label: "1 pot (150 g)", amount: 150 }], { quantity: "450 g" }),
  P(DEMO_CODES.oats, "Rolled oats", "Demo Mill", "100g", n({ kcal: 372, protein: 13.5, carbs: 58.7, fat: 7, satFat: 1.3, sugars: 1.1, fibre: 10, salt: 0.01 }), [{ label: "1 portion (40 g)", amount: 40 }], { quantity: "1 kg" }),
  P(DEMO_CODES.chicken, "Chicken breast fillet", "Sample Farm", "100g", n({ kcal: 106, protein: 23.5, carbs: 0, fat: 1.3, satFat: 0.4, sugars: 0, salt: 0.15 }), [], { quantity: "500 g" }),
  P(DEMO_CODES.bread, "Wholegrain bread", "Demo Bakery", "100g", n({ kcal: 246, protein: 10, carbs: 40, fat: 3.5, satFat: 0.6, sugars: 3, fibre: 7, salt: 1.1 }), [{ label: "1 slice (35 g)", amount: 35 }], { quantity: "800 g" }),
  P(DEMO_CODES.bar, "Protein bar cocoa", "Example Sports", "100g", n({ kcal: 1490 / 4.184, protein: 33, carbs: 30, fat: 14, sugars: 3 }), [{ label: "1 bar (55 g)", amount: 55 }], { energyFromKj: true, quantity: "55 g" }),
  P(DEMO_CODES.cola, "Cola zero", "Fizz Demo", "100ml", n({ kcal: 0.3, protein: 0, carbs: 0, fat: 0, sugars: 0, salt: 0.02 }), [{ label: "1 can (330 ml)", amount: 330 }], { quantity: "330 ml" }),
  P(DEMO_CODES.water, "Lemon sparkling water", "Fizz Demo", "100ml", n({ kcal: 2, protein: 0, carbs: 0.4, fat: 0, sugars: 0.4, salt: 0.01 }), [{ label: "1 bottle (500 ml)", amount: 500 }], { quantity: "500 ml" }),
  P(DEMO_CODES.granola, "Crunchy granola", "Demo Mill", "100g", n({ kcal: 455, protein: 9, carbs: 62, fat: 17 }), [], { quantity: "500 g" }),
];

export const demoFoodProvider: FoodProvider = {
  name: "demo",
  async lookup(c) {
    if (c === DEMO_CODES.down) return { status: "error", error: "unavailable" };
    const p = DEMO_PRODUCTS.find((x) => x.code === c);
    return p ? { status: "found", product: p } : { status: "not_found" };
  },
  async search(q) {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean);
    return { status: "ok", hits: DEMO_PRODUCTS.filter((p) => w.every((x) => `${p.name} ${p.brand}`.toLowerCase().includes(x))).map((p) => ({ code: p.code, name: p.name, brand: p.brand, quantity: p.quantity })) };
  },
};
