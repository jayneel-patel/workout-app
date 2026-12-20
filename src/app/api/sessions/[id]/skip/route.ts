import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { skipSession } from "@/lib/sessions/startSession";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const result = await withClient((client) => skipSession(client, LOCAL_SEED_USER_ID, id));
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
