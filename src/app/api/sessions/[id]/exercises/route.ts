import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { addWorkoutExercise } from "@/lib/sessions/sessionExercises";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id: workoutId } = await ctx.params;
  let body: {
    exerciseId?: string;
    variantId?: string | null;
    supersetWithWorkoutExerciseId?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.exerciseId) {
    return NextResponse.json({ error: "exerciseId is required" }, { status: 400 });
  }

  const result = await withTransaction((client) =>
    addWorkoutExercise(client, userId, workoutId, {
      exerciseId: body.exerciseId!,
      variantId: body.variantId ?? null,
      supersetWithWorkoutExerciseId: body.supersetWithWorkoutExerciseId ?? null,
    }),
  );
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result, { status: 201 });
}
