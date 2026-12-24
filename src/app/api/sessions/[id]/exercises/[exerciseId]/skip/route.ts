import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { discardEmptyPlannedWorkout } from "@/lib/sessions/moveToNextDay";
import { skipWorkoutExercise } from "@/lib/sessions/sessionExercises";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string; exerciseId: string }> },
) {
  const { id: workoutId, exerciseId: workoutExerciseId } = await ctx.params;
  let body: { reason?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const reason = (body.reason ?? "other").trim() || "other";

  const result = await withClient(async (client) => {
    const skipped = await skipWorkoutExercise(client, LOCAL_SEED_USER_ID, workoutId, workoutExerciseId, reason);
    if (skipped.ok) await discardEmptyPlannedWorkout(client, LOCAL_SEED_USER_ID, workoutId);
    return skipped;
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
