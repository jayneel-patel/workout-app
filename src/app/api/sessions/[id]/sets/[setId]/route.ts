import { NextResponse } from "next/server";
import { withClient, withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { deleteSessionSet, moveSessionDrop, updateSessionSet } from "@/lib/sessions/logSet";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string; setId: string }> },
) {
  const { setId } = await ctx.params;
  let body: {
    weight?: number | null;
    reps?: number | null;
    weightUnit?: "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
    weightKind?: "external" | "bodyweight" | "added" | "unknown";
    targetSetNumber?: number;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    if (body.targetSetNumber != null) {
      const result = await withTransaction((client) =>
        moveSessionDrop(client, LOCAL_SEED_USER_ID, setId, Number(body.targetSetNumber)),
      );
      return NextResponse.json(result);
    }
    const result = await withClient((client) =>
      updateSessionSet(client, LOCAL_SEED_USER_ID, {
        setId,
        weight: body.weight,
        reps: body.reps,
        weightUnit: body.weightUnit,
        weightKind: body.weightKind,
      }),
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update set";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string; setId: string }> },
) {
  const { setId } = await ctx.params;
  try {
    const result = await withTransaction((client) =>
      deleteSessionSet(client, LOCAL_SEED_USER_ID, setId),
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete set";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
