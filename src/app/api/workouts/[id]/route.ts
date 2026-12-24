import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { deleteWorkout } from "@/lib/workouts/deleteWorkout";
import { isUuid } from "@/lib/workouts/paths";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Workout not found" }, { status: 404 });
  try {
    const result = await withTransaction((client) => deleteWorkout(client, userId, id));
    if (!result) return NextResponse.json({ error: "Workout not found" }, { status: 404 });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t delete that workout";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
