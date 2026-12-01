import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation } from "@/server/guard";
import { db } from "@/server/db/client";
import {
  applyProviderUpdate, cachedProduct, copyGenericFood, createCustomFood, deleteFood, getFood, refetchProduct, removeBarcode, resetCorrections, saveProduct, setFavourite, updateFood,
} from "@/server/food/library";
import { fetchProductImage } from "@/server/food/images";
import { foodProvider, providerUserAgent } from "@/server/food/provider";
import { firstError, FoodId, FoodInput, Id } from "@/server/food/validation";
import { isDemoMode } from "@/server/env";
import { parseBarcode } from "@/lib/nutrition/barcode";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("saveProduct"), code: z.string().max(20), overrides: FoodInput.optional(), favourite: z.boolean().optional() }),
  z.object({ action: z.literal("create"), food: FoodInput, allowDuplicate: z.boolean().optional(), favourite: z.boolean().optional() }),
  z.object({ action: z.literal("update"), id: Id, food: FoodInput }),
  z.object({ action: z.literal("get"), id: FoodId }),
  z.object({ action: z.literal("delete"), id: Id }),
  z.object({ action: z.literal("favourite"), id: FoodId, favourite: z.boolean() }),
  z.object({ action: z.literal("copyGeneric"), id: FoodId }),
  z.object({ action: z.literal("resetCorrections"), id: Id }),
  z.object({ action: z.literal("refresh"), id: Id }),
  z.object({ action: z.literal("removeBarcode"), id: Id, code: z.string().regex(/^\d{7,14}$/) }),
]);

const err = (error: string, status = 400, extra: object = {}) => NextResponse.json({ error, ...extra }, { status });

/** Your food library: save scanned products, create and edit custom foods, favourites, corrections. */
export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return err(firstError(p.error));
  const d = db(), b = p.data;
  switch (b.action) {
    case "saveProduct": {
      const product = cachedProduct(d, b.code.replace(/\D/g, "").padStart(13, "0").slice(-13)) ?? cachedProduct(d, b.code);
      if (!product) return err("Look the product up first.", 404);
      const imageId = isDemoMode() ? null : await fetchProductImage(d, product.imageUrl, providerUserAgent(d));
      const r = saveProduct(d, product, { imageId, overrides: b.overrides });
      if (r.ok && b.favourite) setFavourite(d, r.id, true);
      return r.ok ? NextResponse.json(r) : err(r.error, r.conflictId ? 409 : 400, { conflictId: r.conflictId });
    }
    case "create": {
      const r = createCustomFood(d, b.food, { allowDuplicate: b.allowDuplicate });
      if (r.ok && b.favourite) setFavourite(d, r.id, true);
      return r.ok ? NextResponse.json(r) : err(r.error, r.conflictId ? 409 : 400, { conflictId: r.conflictId });
    }
    case "update": {
      const r = updateFood(d, b.id, b.food);
      return r.ok ? NextResponse.json(r) : err(r.error, r.conflictId ? 409 : 404, { conflictId: r.conflictId });
    }
    case "get": { const f = getFood(d, b.id); return f ? NextResponse.json({ food: f }) : err("Food not found.", 404); }
    case "delete": return deleteFood(d, b.id) ? NextResponse.json({ ok: true }) : err("Food not found.", 404);
    case "favourite": return setFavourite(d, b.id, b.favourite) ? NextResponse.json({ ok: true }) : err("Food not found.", 404);
    case "copyGeneric": { const r = copyGenericFood(d, b.id); return r.ok ? NextResponse.json(r) : err(r.error, 404); }
    case "resetCorrections": return resetCorrections(d, b.id) ? NextResponse.json({ ok: true }) : err("The original product record is not available.", 404);
    case "removeBarcode": return removeBarcode(d, b.id, b.code) ? NextResponse.json({ ok: true }) : err("Barcode not found.", 404);
    case "refresh": {
      const f = getFood(d, b.id);
      if (!f?.providerCode) return err("Only saved products can be refreshed.", 400);
      const r = await refetchProduct(d, foodProvider(d), f.providerCode);
      if (r.status === "error") return err(r.error === "rate_limited" ? "Too many lookups; try again in a minute." : "Open Food Facts could not be reached.", 503);
      if (r.status === "not_found") return NextResponse.json({ ok: true, changed: [], gone: true });
      return NextResponse.json({ ok: true, changed: applyProviderUpdate(d, b.id, r.product) });
    }
  }
}
