import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { listVariantsForExercise, resolveExerciseWithVariant } from "@/lib/catalog/ensureExercise";
import type { SetupAttributes } from "@/lib/exercises/decompose";

/** GET — list variants for an exercise (for create-workout pickers). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const rows = await withClient((client) => listVariantsForExercise(client, LOCAL_SEED_USER_ID, id));
    return NextResponse.json({ variants: rows });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * POST — ensure a variant exists for this exercise from structured setup attrs.
 * Body: { label?: string, setup?: Partial<SetupAttributes> }
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: { label?: string; setup?: Partial<SetupAttributes> };
  try {
    body = (await req.json()) as { label?: string; setup?: Partial<SetupAttributes> };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const resolved = await withClient((client) =>
      resolveExerciseWithVariant(client, LOCAL_SEED_USER_ID, {
        label: body.label ?? "",
        exerciseId: id,
        setup: body.setup,
      }),
    );
    return NextResponse.json(resolved, { status: resolved.createdVariant ? 201 : 200 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
