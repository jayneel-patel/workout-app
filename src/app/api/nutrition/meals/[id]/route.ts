import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { deleteMeal } from "@/lib/nutrition/meals";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    await withTransaction((client) => deleteMeal(client, LOCAL_SEED_USER_ID, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t remove meal";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
