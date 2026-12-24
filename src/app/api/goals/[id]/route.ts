import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { setGoalStatus, type GoalStatus } from "@/lib/goals/goals";

export const dynamic = "force-dynamic";

const STATUSES: GoalStatus[] = ["active", "achieved", "paused", "abandoned"];

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  let body: { status?: GoalStatus };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.status || !STATUSES.includes(body.status)) {
    return NextResponse.json({ error: "Choose a goal status" }, { status: 400 });
  }
  try {
    await withTransaction((client) => setGoalStatus(client, userId, id, body.status!));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t update goal";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
