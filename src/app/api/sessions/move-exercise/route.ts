import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { movePlannedExerciseToNextDay } from "@/lib/sessions/moveToNextDay";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { performedOn?: string; exerciseId?: string; variantId?: string | null };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.exerciseId) {
    return NextResponse.json({ error: "exerciseId is required" }, { status: 400 });
  }

  try {
    const result = await withTransaction((client) =>
      movePlannedExerciseToNextDay(client, LOCAL_SEED_USER_ID, {
        performedOn: body.performedOn ?? "",
        exerciseId: body.exerciseId!,
        variantId: body.variantId ?? null,
      }),
    );
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not move that move";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
