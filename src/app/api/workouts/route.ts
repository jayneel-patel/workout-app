import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import {
  createManualWorkout,
  type CreateManualWorkoutInput,
} from "@/lib/workouts/createWorkout";
import { invalidateUserHistoryCache } from "@/lib/sessions/historyCache";

/** POST /api/workouts — create a manual workout with catalog variants. */
export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: CreateManualWorkoutInput;
  try {
    body = (await req.json()) as CreateManualWorkoutInput;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await withTransaction((client) =>
      createManualWorkout(client, userId, body),
    );
    invalidateUserHistoryCache(userId);
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Create failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
