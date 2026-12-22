import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { moveSessionExerciseToNextDay } from "@/lib/sessions/moveToNextDay";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string; exerciseId: string }> },
) {
  const { id: workoutId, exerciseId: workoutExerciseId } = await ctx.params;
  try {
    const result = await withTransaction((client) =>
      moveSessionExerciseToNextDay(client, LOCAL_SEED_USER_ID, workoutId, workoutExerciseId),
    );
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not move that movement";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
