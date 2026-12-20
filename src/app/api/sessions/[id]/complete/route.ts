import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { completeSession } from "@/lib/sessions/startSession";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let status: "completed_as_prescribed" | "modified" | undefined;
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.status === "modified" || body?.status === "completed_as_prescribed") {
      status = body.status;
    }
  } catch {
    /* empty body ok — auto-detect */
  }

  try {
    const resolved = await withClient((client) =>
      completeSession(client, LOCAL_SEED_USER_ID, id, status),
    );
    if (!resolved) {
      return NextResponse.json({ error: "Session not found or not active" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, status: resolved });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t publish";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
