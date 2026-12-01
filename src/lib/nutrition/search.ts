/**
 * Local food search ranking (food-search@1). Pure and platform independent: the server ranks your library, the
 * generic food library, recipes, saved meals and cached products with it; the iPhone app can do the same on device.
 * Personalisation (how often and how recently you logged something, favourites) uses only your own local data.
 *
 * Matching, per query word (every word must match something, in any order):
 *   exact word 10 · word starts with it 7 · contained (≥ 3 letters) 4 · one typo (≥ 4 letters; two for ≥ 8) 3.
 * Case, accents and punctuation are ignored ("creme" finds "crème", "rauw" finds "Rauw,"), and so are articles and
 * linking words when the query has other words ("filet de poulet" = "filet poulet").
 * A match in the food's own name counts fully, an alias 0.9, the brand 0.8.
 * Bonuses: the whole query equals the name +15 (an alias +8), the name starts with it +6, brand typed exactly +4,
 * favourite +4, usage 3·ln(1 + times logged in 90 days) (max 10), logged in the last 7 days +3 (30 days +1.5),
 * kind: your foods, recipes and meals +2, saved products +1, generic 0, products only seen before −1.
 * Shorter names win ties (−0.02 per character). Near-duplicates (same normalised name and brand) are shown once.
 */
export type ResultKind = "personal" | "product" | "generic" | "recipe" | "meal" | "cached";

export interface Candidate {
  key: string;
  kind: ResultKind;
  name: string;
  aliases?: string[];
  brand?: string | null;
  favourite?: boolean;
  /** Times logged in the last 90 days and days since the last time. */
  usage?: { count: number; daysAgo: number } | null;
}

export interface Ranked<C extends Candidate> { item: C; score: number }

const KIND_BONUS: Record<ResultKind, number> = { personal: 2, recipe: 2, meal: 2, product: 1, generic: 0, cached: -1 };

/** Lower case, no accents, letters and digits only. */
export function normalise(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-z0-9%]+/g, " ").trim();
}
export const words = (s: string) => normalise(s).split(" ").filter(Boolean);
/** Articles and linking words in Dutch, French and English; ignored in a query that has other words ("filet de poulet"). */
const STOP = new Set(["de", "het", "een", "van", "du", "des", "la", "le", "les", "l", "d", "et", "au", "aux", "a", "the", "of", "and", "an"]);
export const queryWords = (q: string) => { const w = words(q); const rest = w.filter((x) => !STOP.has(x)); return rest.length ? rest : w; };

/** Optimal string alignment distance, stopping early above `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2.splice(0, prev2.length, ...prev);
    prev.splice(0, prev.length, ...cur);
  }
  return prev[b.length]!;
}

/** How well one query word matches one candidate word (0 = not at all). */
export function wordScore(q: string, w: string): number {
  if (q === w) return 10;
  if (w.startsWith(q)) return 7;
  if (q.length >= 3 && w.includes(q)) return 4;
  if (q.length >= 4) {
    const max = q.length >= 8 ? 2 : 1;
    // also compare with the start of a longer word ("kipfil" ~ "kipfilet", "chiken" ~ "chicken")
    const head = w.length > q.length ? w.slice(0, q.length) : w;
    if (editDistance(q, w, max) <= max || (w.length > q.length && editDistance(q, head, max) <= max)) return 3;
  }
  return 0;
}

interface Prepared { name: string[]; aliases: string[][]; brand: string[]; fullName: string; fullBrand: string }
/**
 * Normalised words per candidate text. Keyed by the text (candidate objects are rebuilt for every search), and bounded:
 * a library plus the generic foods is a few thousand entries; past the cap the cache simply starts again.
 */
const cache = new Map<string, Prepared>();
const CACHE_MAX = 20_000;
function prepare(c: Candidate): Prepared {
  const key = `${c.name}${c.brand ?? ""}${(c.aliases ?? []).join("")}`;
  let p = cache.get(key);
  if (!p) {
    p = { name: words(c.name), aliases: (c.aliases ?? []).map(words), brand: words(c.brand ?? ""), fullName: normalise(c.name), fullBrand: normalise(c.brand ?? "") };
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(key, p);
  }
  return p;
}

/** Score of one candidate for a query, or 0 when some query word matches nothing. */
export function scoreCandidate(query: string, c: Candidate): number {
  const qs = queryWords(query);
  if (!qs.length) return 0;
  const p = prepare(c);
  let total = 0;
  for (const q of qs) {
    let best = 0;
    for (const w of p.name) best = Math.max(best, wordScore(q, w));
    if (best < 10) for (const a of p.aliases) for (const w of a) best = Math.max(best, wordScore(q, w) * 0.9);
    if (best < 10) for (const w of p.brand) best = Math.max(best, wordScore(q, w) * 0.8);
    if (best === 0) return 0;
    total += best;
  }
  const q = qs.join(" ");
  if (p.fullName === q) total += 15;
  else if (p.aliases.some((a) => a.join(" ") === q)) total += 8;
  else if (p.fullName.startsWith(q)) total += 6;
  if (p.fullBrand && q.includes(p.fullBrand)) total += 4;
  if (c.favourite) total += 4;
  if (c.usage && c.usage.count > 0) {
    total += Math.min(10, 3 * Math.log(1 + c.usage.count));
    total += c.usage.daysAgo <= 7 ? 3 : c.usage.daysAgo <= 30 ? 1.5 : 0;
  }
  return total + KIND_BONUS[c.kind] - 0.02 * c.name.length;
}

/** Rank candidates for a query: best first, near-duplicates removed, at most `limit`. */
export function rankFoods<C extends Candidate>(query: string, candidates: readonly C[], limit = 30): Ranked<C>[] {
  const scored: Ranked<C>[] = [];
  for (const c of candidates) { const s = scoreCandidate(query, c); if (s > 0) scored.push({ item: c, score: s }); }
  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  const seen = new Set<string>();
  const out: Ranked<C>[] = [];
  for (const r of scored) {
    const k = `${normalise(r.item.name)}|${normalise(r.item.brand ?? "")}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}
