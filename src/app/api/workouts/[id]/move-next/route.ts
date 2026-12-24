import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { moveWorkoutToNextDay } from "@/lib/sessions/moveToNextDay";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const result = await withTransaction((client) => moveWorkoutToNextDay(client, LOCAL_SEED_USER_ID, id));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t move that workout";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
