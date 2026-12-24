import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { deleteMeal } from "@/lib/nutrition/meals";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  try {
    await withTransaction((client) => deleteMeal(client, userId, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t remove meal";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
