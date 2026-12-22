import { NextResponse } from "next/server";
import { withClient, withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { createGoal, listGoals } from "@/lib/goals/goals";

export const dynamic = "force-dynamic";

export async function GET() {
  const goals = await withClient((client) => listGoals(client, LOCAL_SEED_USER_ID));
  return NextResponse.json({ goals });
}

export async function POST(req: Request) {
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
      createGoal(client, LOCAL_SEED_USER_ID, {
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
