import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient, withTransaction } from "@/lib/db/client";
import { loadWorkoutFeedback, saveWorkoutFeedback, type WorkoutFeedbackInput } from "@/lib/feedback/feedback";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  const feedback = await withClient((client) => loadWorkoutFeedback(client, userId, id));
  if (!feedback) return NextResponse.json({ error: "Workout not found" }, { status: 404 });
  return NextResponse.json(feedback);
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  let body: WorkoutFeedbackInput;
  try {
    body = (await req.json()) as WorkoutFeedbackInput;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const feedback = await withTransaction((client) =>
      saveWorkoutFeedback(client, userId, id, body),
    );
    return NextResponse.json(feedback);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save feedback";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
