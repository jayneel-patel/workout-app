import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { updateSessionTitle } from "@/lib/sessions/startSession";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: { title?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (typeof body.title !== "string") {
    return NextResponse.json({ error: "title is required" }, { status: 400 });
  }

  try {
    const updated = await withClient((client) =>
      updateSessionTitle(client, LOCAL_SEED_USER_ID, id, body.title as string),
    );
    if (!updated) return NextResponse.json({ error: "Workout not found" }, { status: 404 });
    return NextResponse.json({ ok: true, title: updated.title });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update title";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
