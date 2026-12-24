import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { updateWorkoutExerciseSuperset } from "@/lib/sessions/sessionExercises";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string; exerciseId: string }> },
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id: workoutId, exerciseId } = await ctx.params;
  let body: { pairWithWorkoutExerciseId?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = await withTransaction((client) =>
    updateWorkoutExerciseSuperset(client, userId, workoutId, exerciseId, {
      pairWithWorkoutExerciseId: body.pairWithWorkoutExerciseId ?? null,
    }),
  );
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
