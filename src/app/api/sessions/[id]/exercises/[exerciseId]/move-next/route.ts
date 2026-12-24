import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { moveSessionExerciseToNextDay } from "@/lib/sessions/moveToNextDay";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string; exerciseId: string }> },
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id: workoutId, exerciseId: workoutExerciseId } = await ctx.params;
  try {
    const result = await withTransaction((client) =>
      moveSessionExerciseToNextDay(client, userId, workoutId, workoutExerciseId),
    );
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not move that movement";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
