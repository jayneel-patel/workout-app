import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { skipSession } from "@/lib/sessions/startSession";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  let result;
  try {
    result = await withClient((client) => skipSession(client, userId, id));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t skip";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  if (!result) return NextResponse.json({ error: "Session not found or not skippable" }, { status: 404 });
  if (result.kind === "restored") {
    return NextResponse.json({
      ok: true,
      restored: true,
      status: result.status,
      historyPath: result.historyPath,
    });
  }
  return NextResponse.json({ ok: true, restored: false, status: "skipped" });
}
