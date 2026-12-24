import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { logSessionSet } from "@/lib/sessions/logSet";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  // workout id is validated indirectly via workout_exercise ownership in logSessionSet
  await ctx.params;

  let body: {
    workoutExerciseId?: string;
    weight?: number | null;
    reps?: number | null;
    weightUnit?: "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
    weightKind?: "external" | "bodyweight" | "added" | "unknown";
    notes?: string;
    isDrop?: boolean;
    setNumber?: number;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.workoutExerciseId) {
    return NextResponse.json({ error: "workoutExerciseId is required" }, { status: 400 });
  }

  try {
    const result = await withClient((client) =>
      logSessionSet(client, userId, {
        workoutExerciseId: body.workoutExerciseId!,
        weight: body.weight,
        reps: body.reps,
        weightUnit: body.weightUnit,
        weightKind: body.weightKind,
        notes: body.notes,
        isDrop: body.isDrop,
        setNumber: body.setNumber,
      }),
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to log set";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
