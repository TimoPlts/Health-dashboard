import { describe, expect, it } from "vitest";
import { checkDigit, expandUpcE, parseBarcode, validCheckDigit } from "@/lib/nutrition/barcode";
import { EMPTY_NUTRIENTS, energyFromMacros, macroSplit, nutrientProblems, roundNutrients, scaleNutrients, sumNutrients, type Nutrients } from "@/lib/nutrition/nutrients";
import { cleanText, normaliseOff, normaliseOffSearch, safeImageUrl } from "@/lib/nutrition/off";
import { adherence, averageDays, baseAmount, computeRecipe, energyBalanceDays, entryNutrients, totalOf, type DaySummary } from "@/lib/nutrition/diary";
import { normaliseNutritionSettings, DEFAULT_MEALS } from "@/lib/nutrition/settings";
import { rollingLimiter, userAgent } from "@/server/food/off-client";

// FICTIONAL values only. Barcodes in GTIN tests are constructed from check-digit arithmetic, not real products.
const N = (v: Partial<Nutrients>): Nutrients => ({ ...EMPTY_NUTRIENTS, ...v });
const gtin = (body: string) => `${body}${checkDigit(body)}`;

describe("barcodes (GS1 check digit, normal form, in-store codes)", () => {
  it("validates check digits and rejects typos", () => {
    const c = gtin("000000000101");
    expect(validCheckDigit(c)).toBe(true);
    const typo = c.slice(0, -1) + String((Number(c.at(-1)) + 1) % 10);
    expect(parseBarcode(typo)).toBeNull();
    expect(parseBarcode("abc")).toBeNull();
    expect(parseBarcode("1234567")).toBeNull();
  });
  it("normalises UPC-A to 13 digits and keeps EAN-8; ignores spaces and dashes", () => {
    const upca = gtin("01234567890");
    expect(parseBarcode(upca)).toMatchObject({ code: `0${upca}`, kind: "upca", restricted: false });
    const ean8 = gtin("9638507");
    expect(parseBarcode(ean8)).toMatchObject({ code: ean8, kind: "ean8" });
    const ean13 = gtin("590123412345");
    expect(parseBarcode(`${ean13.slice(0, 4)} ${ean13.slice(4, 8)}-${ean13.slice(8)}`)?.code).toBe(ean13);
    expect(parseBarcode(`0${ean13}`)?.code).toBe(ean13); // GTIN-14 with leading zero
  });
  it("expands UPC-E (zero suppression) to UPC-A", () => {
    // UPC-E 0425261(4) ↔ UPC-A 042100005264 (GS1 example).
    expect(expandUpcE("04252614")).toBe("042100005264");
    expect(parseBarcode("04252614", "upce")).toMatchObject({ code: "0042100005264", kind: "upce" });
    expect(expandUpcE("04252615")).toBeNull();
  });
  it("marks prefix-2 EAN-13 as an in-store code with item and variable parts", () => {
    const c = gtin("210123401250");
    const b = parseBarcode(c)!;
    expect(b).toMatchObject({ restricted: true, item: "2101234", variable: "01250" });
    expect(parseBarcode(gtin("5401234567890".slice(0, 12)))?.restricted).toBe(false);
  });
});

describe("nutrients (missing stays missing)", () => {
  it("scales and sums, counting entries without a value instead of adding 0", () => {
    const a = scaleNutrients(N({ kcal: 200, protein: 10 }), 150);
    expect(a.kcal).toBe(300);
    expect(a.fat).toBeNull();
    const s = sumNutrients([N({ kcal: 100, protein: 5 }), N({ kcal: 50 }), N({})]);
    expect(s.values.kcal).toBe(150);
    expect(s.missing.kcal).toBe(1);
    expect(s.values.protein).toBe(5);
    expect(s.missing.protein).toBe(2);
    expect(s.values.salt).toBeNull();
  });
  it("Atwater energy, macro split and plausibility warnings", () => {
    expect(energyFromMacros(N({ protein: 10, carbs: 20, fat: 5 }))).toBe(165);
    expect(energyFromMacros(N({ protein: 10, carbs: 20 }))).toBeNull();
    expect(macroSplit(N({ protein: 25, carbs: 0, fat: 0 }))).toEqual({ protein: 1, carbs: 0, fat: 0 });
    expect(nutrientProblems(N({ kcal: 165, protein: 10, carbs: 20, fat: 5 }))).toEqual([]);
    const bad = nutrientProblems(N({ kcal: 50, protein: 10, carbs: 20, fat: 5, satFat: 7, sugars: 30 })).map((p) => p.kind).sort();
    expect(bad).toEqual(["energy", "subset", "subset"]);
    expect(nutrientProblems(N({ protein: 60, carbs: 60 })).map((p) => p.kind)).toEqual(["mass"]);
    expect(nutrientProblems(N({ kcal: 950 })).map((p) => p.kind)).toEqual(["range"]);
    expect(roundNutrients(N({ kcal: 99.6, protein: 1.04, salt: 0.123 }))).toMatchObject({ kcal: 100, protein: 1, salt: 0.12 });
  });
});

describe("Open Food Facts normalisation (untrusted input)", () => {
  const product = (p: Record<string, unknown>) => ({ status: 1, product: { code: "0000000001018", product_name: "Demo yoghurt", ...p } });
  it("maps nutrients per 100 g, keeps missing values null and converts kJ-only energy", () => {
    const r = normaliseOff(product({ nutriments: { "energy-kj_100g": 418.4, proteins_100g: "10,5", fat_100g: 1, carbohydrates_100g: 4 }, quantity: "500 g" }), "x");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.product.nutrients.kcal).toBeCloseTo(100);
    expect(r.product.energyFromKj).toBe(true);
    expect(r.product.nutrients.protein).toBe(10.5);
    expect(r.product.nutrients.fibre).toBeNull();
    expect(r.product.basis).toBe("100g");
  });
  it("detects liquids, servings in the same unit, and drops implausible numbers", () => {
    const r = normaliseOff(product({ nutriments: { "energy-kcal_100g": 42, proteins_100g: -3, sugars_100g: 400 }, quantity: "33 cl", product_quantity_unit: "ml", serving_quantity: 330, serving_quantity_unit: "ml", serving_size: "1 can" }), "x");
    if (!r.ok) throw new Error("expected ok");
    expect(r.product.basis).toBe("100ml");
    expect(r.product.servings).toEqual([{ label: "1 can", amount: 330 }]);
    expect(r.product.nutrients.protein).toBeNull();
    expect(r.product.nutrients.sugars).toBeNull();
  });
  it("cleans text, accepts only Open Food Facts image URLs and treats empty stubs as not found", () => {
    expect(cleanText("  Choco‮\u0000late   bar ")).toBe("Chocolate bar");
    expect(cleanText("x".repeat(300))!.length).toBe(120);
    expect(safeImageUrl("https://images.openfoodfacts.org/images/products/540/014/155/0368/front_fr.3.200.jpg")).toBeTruthy();
    expect(safeImageUrl("http://images.openfoodfacts.org/images/products/1/front.jpg")).toBeNull();
    expect(safeImageUrl("https://evil.example/images/products/1/front.jpg")).toBeNull();
    expect(safeImageUrl("https://user:pw@images.openfoodfacts.org/images/products/1/front.jpg")).toBeNull();
    expect(safeImageUrl("javascript:alert(1)")).toBeNull();
    expect(normaliseOff({ status: 1, product: { code: "1" } }, "x")).toEqual({ ok: false, reason: "not_found" });
    expect(normaliseOff({ status: 0 }, "x")).toEqual({ ok: false, reason: "not_found" });
    expect(normaliseOff("nonsense", "x")).toEqual({ ok: false, reason: "invalid" });
  });
  it("search hits: identifiers and names only, brand prefixes removed, junk skipped", () => {
    const hits = normaliseOffSearch({ hits: [{ code: "0000000001018", product_name: "Skyr", brands: ["xx:Demo"] }, { code: "<script>", product_name: "x" }, { code: "0000000001025" }] });
    expect(hits).toEqual([{ code: "0000000001018", name: "Skyr", brand: "Demo", quantity: null }]);
  });
});

describe("diary arithmetic and recipes", () => {
  const per = N({ kcal: 120, protein: 10, carbs: 10, fat: 4 });
  it("logs by grams, servings or quick entry; incompatible units give no values", () => {
    expect(entryNutrients({ basis: "100g", per, quantity: 150, unit: "g", servingAmount: null }).kcal).toBe(180);
    expect(entryNutrients({ basis: "100g", per, quantity: 2, unit: "serving", servingAmount: 40 }).kcal).toBe(96);
    expect(entryNutrients({ basis: "serving", per, quantity: 1.5, unit: "serving", servingAmount: null }).kcal).toBe(180);
    expect(baseAmount({ basis: "100ml", quantity: 100, unit: "g", servingAmount: null })).toBeNull();
    expect(entryNutrients({ basis: "100ml", per, quantity: 100, unit: "g", servingAmount: null }).kcal).toBeNull();
    expect(totalOf([{ basis: "100g", per, quantity: 100, unit: "g", servingAmount: null }, { basis: "serving", per: N({ kcal: 300 }), quantity: 1, unit: "serving", servingAmount: null }]).values.kcal).toBe(420);
  });
  it("recipe per serving and per 100 g cooked; energy is conserved, missing nutrients propagate", () => {
    const r = computeRecipe([
      { name: "rice (dry)", basis: "100g", per: N({ kcal: 350, protein: 7, carbs: 78, fat: 1, fibre: 1 }), quantity: 200, unit: "g", servingAmount: null },
      { name: "chicken (raw)", basis: "100g", per: N({ kcal: 110, protein: 23, carbs: 0, fat: 2 }), quantity: 400, unit: "g", servingAmount: null },
    ], { cookedGrams: 1000, servings: 4 });
    expect(r.total.kcal).toBe(1140);
    expect(r.perServing.kcal).toBe(285);
    expect(r.per100g!.kcal).toBeCloseTo(114);
    expect(r.ingredientGrams).toBe(600);
    expect(r.incomplete).toContain("fibre"); // chicken has no fibre value → unknown for the recipe
    expect(r.total.fibre).toBeNull();
    expect(computeRecipe([], { cookedGrams: null, servings: 1 }).total.kcal).toBeNull();
  });
});

describe("summaries: complete days only, never zero for missing", () => {
  const day = (date: string, kcal: number | null, complete: boolean, protein: number | null = 100): DaySummary => ({
    date, complete, totals: sumNutrients(kcal === null ? [] : [N({ kcal, protein })]),
  });
  it("averages and adherence use complete days only", () => {
    const days = [day("2026-03-01", 2000, true), day("2026-03-02", 3000, false), day("2026-03-03", 2200, true, 150), day("2026-03-04", null, true)];
    const a = averageDays(days);
    expect(a.days).toBe(2);
    expect(a.values.kcal).toBe(2100);
    const ad = adherence(days, { kcal: 2100, protein: 120, carbs: null, fat: null, fibre: null });
    expect(ad.kcal).toEqual({ within: 2, of: 2 });
    expect(ad.protein).toEqual({ reached: 1, of: 2 });
    expect(adherence(days, { kcal: null, protein: null, carbs: null, fat: null, fibre: null })).toEqual({ kcal: null, protein: null });
  });
  it("energy balance needs a complete, finished day with expenditure, and ≥ 4 such days", () => {
    const exp = new Map([["2026-03-01", 2500], ["2026-03-02", 2500], ["2026-03-03", 2400], ["2026-03-05", 2600], ["2026-03-06", 2500]]);
    const days = [day("2026-03-01", 2000, true), day("2026-03-02", 2600, false), day("2026-03-03", 2200, true), day("2026-03-05", 2100, true), day("2026-03-06", 2000, true), day("2026-03-07", 1000, true)];
    const b = energyBalanceDays(days, exp, "2026-03-07");
    expect(b.days.find((d) => d.date === "2026-03-02")!.balance).toBeNull(); // not marked complete
    expect(b.days.find((d) => d.date === "2026-03-07")!.balance).toBeNull(); // today: not over yet
    expect(b.have).toBe(4);
    expect(b.mean).toBe((-500 - 200 - 500 - 500) / 4);
    expect(energyBalanceDays(days.slice(0, 3), exp, "2026-03-07").mean).toBeNull();
    // A complete day with an entry lacking calories is excluded.
    const partial: DaySummary = { date: "2026-03-01", complete: true, totals: sumNutrients([N({ kcal: 500 }), N({ protein: 20 })]) };
    expect(energyBalanceDays([partial], exp, "2026-03-07").days[0]!.balance).toBeNull();
  });
});

describe("settings and provider etiquette", () => {
  it("targets are optional and validated; meals default to four", () => {
    const s = normaliseNutritionSettings({ targets: { kcal: 2200, protein: -5, fat: "x" }, meals: [{ id: "BAD id", name: "x" }], offContact: "<script>" });
    expect(s.targets).toEqual({ kcal: 2200, protein: null, carbs: null, fat: null, fibre: null });
    expect(s.meals).toEqual(DEFAULT_MEALS);
    expect(s.offContact).toBeNull();
    expect(normaliseNutritionSettings(null).targets.kcal).toBeNull();
  });
  it("rolling limiter refuses above the per-minute budget; user agent carries no personal data by default", () => {
    let now = 0;
    const take = rollingLimiter(2, () => now);
    expect([take(), take(), take()]).toEqual([true, true, false]);
    now = 60_001;
    expect(take()).toBe(true);
    expect(userAgent("0.8.0", null)).toBe("Baseline/0.8.0 (self-hosted personal app)");
  });
});
