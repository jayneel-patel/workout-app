import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient, withTransaction } from "@/lib/db/client";
import { createUserVariant } from "@/lib/catalog/createUserVariant";
import { listVariantsForExercise, resolveExerciseWithVariant } from "@/lib/catalog/ensureExercise";
import type { SetupAttributes } from "@/lib/exercises/decompose";
import { isUuid } from "@/lib/workouts/paths";

/** GET — list variants for an exercise (for create-workout pickers). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Movement not found" }, { status: 404 });
  try {
    const rows = await withClient((client) => listVariantsForExercise(client, userId, id));
    return NextResponse.json({ variants: rows });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * POST — save a setup or attachment under this movement.
 * Body: { name?: string, currentVariantId?: string | null, label?: string, setup?: Partial<SetupAttributes> }
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Movement not found" }, { status: 404 });
  let body: {
    name?: string;
    currentVariantId?: string | null;
    label?: string;
    setup?: Partial<SetupAttributes>;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    if (body.name != null) {
      const created = await withTransaction((client) =>
        createUserVariant(client, userId, id, body.name ?? "", body.currentVariantId),
      );
      return NextResponse.json(created, { status: created.created ? 201 : 200 });
    }
    const resolved = await withClient((client) =>
      resolveExerciseWithVariant(client, userId, {
        label: body.label ?? "",
        exerciseId: id,
        setup: body.setup,
      }),
    );
    return NextResponse.json(resolved, { status: resolved.createdVariant ? 201 : 200 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Couldn’t add that attachment";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
