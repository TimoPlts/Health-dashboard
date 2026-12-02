import { NextResponse } from "next/server";
import { z } from "zod";
import { guardMutation, isAuthenticated } from "@/server/guard";
import { db } from "@/server/db/client";
import { featureState, saveFeatures } from "@/server/features";
import { FEATURE_KEYS } from "@/lib/features";

/** Feature choices (lib/features.ts): presets or individual features. Turning a feature off never deletes data. */
const Body = z.union([
  z.object({ mode: z.enum(["health", "nutrition", "lifestyle"]) }),
  z.object({ on: z.object(Object.fromEntries(FEATURE_KEYS.map((k) => [k, z.boolean().optional()]))).strict() }),
]);

export async function GET() {
  if (!(await isAuthenticated())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(featureState(db()));
}

export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid choice." }, { status: 400 });
  return NextResponse.json(saveFeatures(db(), p.data as never));
}
