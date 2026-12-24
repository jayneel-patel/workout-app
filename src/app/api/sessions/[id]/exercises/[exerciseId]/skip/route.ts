import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { discardEmptyPlannedWorkout } from "@/lib/sessions/moveToNextDay";
import { skipWorkoutExercise } from "@/lib/sessions/sessionExercises";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string; exerciseId: string }> },
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id: workoutId, exerciseId: workoutExerciseId } = await ctx.params;
  let body: { reason?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const reason = (body.reason ?? "other").trim() || "other";

  const result = await withClient(async (client) => {
    const skipped = await skipWorkoutExercise(client, userId, workoutId, workoutExerciseId, reason);
    if (skipped.ok) await discardEmptyPlannedWorkout(client, userId, workoutId);
    return skipped;
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
