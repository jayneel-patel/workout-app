import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { promoteWorkoutToSession } from "@/lib/sessions/startSession";

export const dynamic = "force-dynamic";

/** Promote a history/import workout into an editable Train session. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  let status: "in_progress" | "planned" = "in_progress";
  try {
    const body = await req.json();
    if (body?.status === "planned") status = "planned";
  } catch {
    // empty body ok
  }

  try {
    const ok = await withClient((client) =>
      promoteWorkoutToSession(client, userId, id, status),
    );
    if (!ok) return NextResponse.json({ error: "Workout not found" }, { status: 404 });
    return NextResponse.json({ ok: true, sessionPath: `/session/${id}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t open for editing";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
