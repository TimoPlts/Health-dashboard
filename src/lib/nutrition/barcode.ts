/**
 * Retail barcodes (GTIN): validation, normalisation and in-store (variable-measure) codes. Pure.
 *
 * - EAN-13, EAN-8, UPC-A and UPC-E are accepted. The check digit is verified (GS1 General Specifications §7.9: weights
 *   3,1,3,… from the right, excluding the check digit).
 * - Normal form: UPC-A (12 digits) and UPC-E (expanded to UPC-A) become 13 digits with a leading 0, the form Open Food
 *   Facts uses; EAN-13 and EAN-8 are kept as they are. A 14-digit GTIN with a leading 0 is shortened to 13.
 * - EAN-13 codes starting with 2 (prefixes 20–29) are **restricted circulation numbers**: each shop decides their meaning.
 *   Butchers and fresh counters use them for weighed items: typically an item number followed by the weight or the
 *   price and a check digit. They are not global products, so no database can know them. Baseline treats the first 7
 *   digits as the item part and lets you link it to a food once; the 5 digits after it are the variable part, which you
 *   can mark as "weight in grams" for that item if your shop encodes the weight (it cannot be inferred).
 * - EAN-8 codes starting with 0 or 2 are also restricted (shop-internal).
 */
export type BarcodeKind = "ean13" | "ean8" | "upca" | "upce";
export interface Barcode {
  /** Normalised code (13 or 8 digits). */
  code: string;
  kind: BarcodeKind;
  /** Shop-internal / variable-measure code (prefix 2 on EAN-13, 0 or 2 on EAN-8). */
  restricted: boolean;
  /** For restricted EAN-13: the item part (first 7 digits) and the variable part (digits 8–12). */
  item: string | null;
  variable: string | null;
}

export function checkDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}
export const validCheckDigit = (code: string) => /^\d{8,14}$/.test(code) && checkDigit(code.slice(0, -1)) === Number(code.at(-1));

/** UPC-E (8 digits, number system 0 or 1) → UPC-A (12 digits), per the GS1/UCC zero-suppression rules. */
export function expandUpcE(upce: string): string | null {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const ns = upce[0], d = upce.slice(1, 7), check = upce[7];
  const last = d[5];
  let body: string;
  if (last === "0" || last === "1" || last === "2") body = `${d[0]}${d[1]}${last}0000${d[2]}${d[3]}${d[4]}`;
  else if (last === "3") body = `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`;
  else if (last === "4") body = `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`;
  else body = `${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${last}`;
  const upca = `${ns}${body}${check}`;
  return validCheckDigit(upca) ? upca : null;
}

/**
 * Parse what a scanner or a person typed. Spaces and dashes are ignored. Returns null for anything that is not a
 * valid GTIN. `hint` is the format reported by the scanner (UPC-E and EAN-8 are both 8 digits).
 */
export function parseBarcode(raw: string, hint?: BarcodeKind): Barcode | null {
  let s = raw.replace(/[\s-]/g, "");
  if (!/^\d{8,14}$/.test(s)) return null;
  if (s.length === 14 && s[0] === "0") s = s.slice(1);
  let kind: BarcodeKind;
  let code: string;
  if (s.length === 8) {
    if (hint === "upce") {
      const a = expandUpcE(s);
      if (!a) return null;
      kind = "upce"; code = `0${a}`;
    } else {
      if (!validCheckDigit(s)) return null;
      kind = "ean8"; code = s;
    }
  } else if (s.length === 12) {
    if (!validCheckDigit(s)) return null;
    kind = "upca"; code = `0${s}`;
  } else if (s.length === 13) {
    if (!validCheckDigit(s)) return null;
    kind = s[0] === "0" ? "upca" : "ean13"; code = s;
  } else return null;
  const restricted13 = code.length === 13 && code[0] === "2";
  const restricted = restricted13 || (code.length === 8 && (code[0] === "0" || code[0] === "2"));
  return { code, kind, restricted, item: restricted13 ? code.slice(0, 7) : null, variable: restricted13 ? code.slice(7, 12) : null };
}

/** Grams from the variable part of an in-store code, when you marked that item as weight-encoded (5 digits = grams). */
export const variableGrams = (b: Barcode): number | null => (b.variable !== null && Number(b.variable) > 0 ? Number(b.variable) : null);
