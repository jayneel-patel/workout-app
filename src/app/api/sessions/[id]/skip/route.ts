import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { skipSession } from "@/lib/sessions/startSession";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ok = await withClient((client) => skipSession(client, LOCAL_SEED_USER_ID, id));
  if (!ok) return NextResponse.json({ error: "Session not found or not skippable" }, { status: 404 });
  return NextResponse.json({ ok: true, status: "skipped" });
}
