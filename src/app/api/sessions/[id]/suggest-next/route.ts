import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { suggestNextMovements } from "@/lib/sessions/nextMovement";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id: workoutId } = await ctx.params;
  try {
    const suggestions = await withClient((client) =>
      suggestNextMovements(client, userId, workoutId, 5),
    );
    return NextResponse.json({ suggestions });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t suggest next movement";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
