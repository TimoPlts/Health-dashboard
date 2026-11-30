import { describe, expect, it } from "vitest";
import { editDistance, normalise, rankFoods, scoreCandidate, wordScore, type Candidate } from "@/lib/nutrition/search";
import { REFERENCE_FOODS, REFERENCE_SOURCE, isReferenceId, referenceFood } from "@/lib/nutrition/reference";
import { NUTRIENT_KEYS } from "@/lib/nutrition/nutrients";

const generic: Candidate[] = REFERENCE_FOODS.map((f) => ({ key: f.id, kind: "generic", name: f.name, aliases: [f.names.en, f.names.fr, ...f.aliases] }));
const top = (q: string, list = generic, n = 3) => rankFoods(q, list, n).map((r) => r.item.name);

describe("generic food library (reference-foods@1)", () => {
  it("has the curated CIQUAL 2025 selection with attribution", () => {
    expect(REFERENCE_FOODS.length).toBeGreaterThan(300);
    expect(REFERENCE_SOURCE.licence).toMatch(/Licence Ouverte/);
    expect(REFERENCE_SOURCE.attribution).toMatch(/Anses\. 2025/);
    expect(new Set(REFERENCE_FOODS.map((f) => f.id)).size).toBe(REFERENCE_FOODS.length);
  });
  it("covers the fitness and meal-prep categories", () => {
    const cats = new Set(REFERENCE_FOODS.map((f) => f.category));
    for (const c of ["meat", "poultry", "fish", "egg", "dairy", "grain", "bread", "potato", "legume", "vegetable", "fruit", "nut", "fat", "cooking"]) expect(cats.has(c)).toBe(true);
  });
  it("keeps raw and cooked as separate entries with their own values", () => {
    const raw = referenceFood("ref:ciqual:9100")!, cooked = referenceFood("ref:ciqual:9104")!;
    expect(raw.name).toMatch(/droog/); expect(cooked.name).toMatch(/gekookt/);
    expect(raw.nutrients.kcal).toBe(350); expect(cooked.nutrients.kcal).toBe(155);
  });
  it("copies CIQUAL values unchanged and never turns unknown into 0", () => {
    const chicken = referenceFood("ref:ciqual:36017")!;
    expect(chicken.nutrients).toMatchObject({ kcal: 110, protein: 23.4, fat: 1.5 });
    expect(chicken.below.sugars).toBe("traces");
    for (const f of REFERENCE_FOODS) for (const k of NUTRIENT_KEYS) {
      const v = f.nutrients[k];
      expect(v === null || (typeof v === "number" && v >= 0)).toBe(true);
      if (v === 0 && f.below[k]) expect(f.below[k]).toMatch(/traces|</);
    }
    // the few values CIQUAL did not analyse stay null
    expect(REFERENCE_FOODS.some((f) => NUTRIENT_KEYS.some((k) => f.nutrients[k] === null))).toBe(true);
  });
  it("recognises reference ids", () => {
    expect(isReferenceId("ref:ciqual:9104")).toBe(true);
    expect(isReferenceId("3f1c-uuid")).toBe(false);
    expect(referenceFood("ref:ciqual:1")).toBeNull();
  });
});

describe("search ranking (food-search@1)", () => {
  it("ignores case, accents and punctuation", () => {
    expect(normalise("Crème fraîche, Épaisse!")).toBe("creme fraiche epaisse");
    expect(top("PROTEINEYOGHURT")[0]).toMatch(/Proteïneyoghurt/);
  });
  it("finds Dutch, English and French names", () => {
    expect(top("kipfilet")[0]).toMatch(/^Kipfilet/);
    expect(top("chicken breast")[0]).toMatch(/^Kipfilet/);
    expect(top("filet de poulet")[0]).toMatch(/^Kipfilet/);
    expect(top("blanc de poulet")[0]).toMatch(/^Kippenham/); // French for sliced chicken ham
    expect(top("havermout")[0]).toMatch(/^Havermout/);
    expect(top("oats")[0]).toMatch(/^Havermout/);
    expect(top("frieten")[0]).toMatch(/Frieten/);
  });
  it("distinguishes raw from cooked", () => {
    expect(top("rijst gekookt")[0]).toMatch(/rijst, gekookt/i);
    expect(top("rice raw")[0]).toMatch(/rijst, droog|rijst/i);
    expect(top("kipfilet gebakken")[0]).toBe("Kipfilet, zonder vel, gebakken/gegrild");
    expect(top("kipfilet rauw", generic, 2).every((n) => /rauw/.test(n))).toBe(true);
    expect(top("kipfilet zonder vel rauw")[0]).toBe("Kipfilet, zonder vel, rauw");
  });
  it("tolerates a typo and partial words", () => {
    expect(editDistance("chiken", "chicken")).toBe(1);
    expect(editDistance("banaan", "banana")).toBe(1); // one swap of neighbouring letters
    expect(wordScore("kipfil", "kipfilet")).toBe(7);
    expect(top("bananna")[0]).toMatch(/^Banaan/);
    expect(top("brocolli")[0]).toMatch(/^Broccoli/);
    expect(top("griek yog")[0]).toMatch(/Griekse yoghurt/);
  });
  it("requires every word to match", () => {
    expect(scoreCandidate("kip xyzzy", generic[0]!)).toBe(0);
    expect(rankFoods("qqqq", generic)).toHaveLength(0);
  });
  it("ranks your usage, favourites and own foods above generic matches", () => {
    const list: Candidate[] = [
      { key: "g1", kind: "generic", name: "Yoghurt natuur" },
      { key: "p1", kind: "product", name: "Yoghurt natuur", brand: "Boerderij (fictional)", usage: { count: 30, daysAgo: 1 } },
      { key: "p2", kind: "personal", name: "Yoghurt met granola (fictional)", favourite: true },
    ];
    const r = rankFoods("yoghurt", list);
    expect(r[0]!.item.key).toBe("p1");
    expect(r.map((x) => x.item.key)).toContain("g1");
  });
  it("matches brands and boosts an exact brand", () => {
    const list: Candidate[] = [
      { key: "a", kind: "product", name: "Skyr natuur", brand: "Nordic (fictional)" },
      { key: "b", kind: "product", name: "Skyr vanille", brand: "Other (fictional)" },
    ];
    expect(rankFoods("nordic skyr", list)[0]!.item.key).toBe("a");
  });
  it("shows near-duplicates once", () => {
    const list: Candidate[] = [
      { key: "a", kind: "cached", name: "Havermout", brand: "Merk (fictional)" },
      { key: "b", kind: "product", name: "HAVERMOUT", brand: "merk (fictional)" },
    ];
    const r = rankFoods("havermout", list);
    expect(r).toHaveLength(1);
    expect(r[0]!.item.key).toBe("b"); // the saved product ranks above the cached copy
  });
  it("is fast enough to run on every keystroke", () => {
    const many: Candidate[] = [...generic, ...Array.from({ length: 1500 }, (_, i): Candidate => ({ key: `c${i}`, kind: "personal", name: `Fictional food ${i} met kip` }))];
    const t = performance.now();
    for (const q of ["kip", "rijst gekookt", "yoghurt", "banana", "brocolli"]) rankFoods(q, many);
    expect((performance.now() - t) / 5).toBeLessThan(60);
  });
});
