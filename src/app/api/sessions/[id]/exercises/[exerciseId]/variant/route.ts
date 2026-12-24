import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { updateWorkoutExerciseVariant } from "@/lib/sessions/sessionExercises";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string; exerciseId: string }> },
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id: workoutId, exerciseId: workoutExerciseId } = await ctx.params;
  let body: { variantId?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = await withClient((client) =>
    updateWorkoutExerciseVariant(
      client,
      userId,
      workoutId,
      workoutExerciseId,
      body.variantId ?? null,
    ),
  );
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
