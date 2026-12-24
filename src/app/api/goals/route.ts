import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient, withTransaction } from "@/lib/db/client";
import { createGoal, listGoals } from "@/lib/goals/goals";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const goals = await withClient((client) => listGoals(client, userId));
  return NextResponse.json({ goals });
}

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: {
    exerciseId?: string;
    variantId?: string | null;
    targetValue?: number;
    targetReps?: number | null;
    targetDate?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.exerciseId || body.targetValue == null) {
    return NextResponse.json({ error: "Pick a lift and a target weight" }, { status: 400 });
  }
  try {
    const goal = await withTransaction((client) =>
      createGoal(client, userId, {
        exerciseId: body.exerciseId!,
        variantId: body.variantId ?? null,
        targetValue: Number(body.targetValue),
        targetReps: body.targetReps ?? 1,
        targetDate: body.targetDate ?? null,
      }),
    );
    return NextResponse.json(goal, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save goal";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
