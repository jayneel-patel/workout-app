import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import {
  createManualWorkout,
  type CreateManualWorkoutInput,
} from "@/lib/workouts/createWorkout";
import { invalidateUserHistoryCache } from "@/lib/sessions/historyCache";

/** POST /api/workouts — create a manual workout with catalog variants. */
export async function POST(req: Request) {
  let body: CreateManualWorkoutInput;
  try {
    body = (await req.json()) as CreateManualWorkoutInput;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await withTransaction((client) =>
      createManualWorkout(client, LOCAL_SEED_USER_ID, body),
    );
    invalidateUserHistoryCache(LOCAL_SEED_USER_ID);
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Create failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
