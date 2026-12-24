import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { updateRotation, type ModifiedWorkoutRule } from "@/lib/rotations/rotations";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  let body: {
    name?: string;
    modifiedWorkoutRule?: ModifiedWorkoutRule;
    currentPosition?: number;
    steps?: { templateId: string; weekday?: number | null }[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const rotation = await withTransaction((client) =>
      updateRotation(client, userId, id, body),
    );
    return NextResponse.json({ rotation });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t update rotation";
    const status = /not found/i.test(message) ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
