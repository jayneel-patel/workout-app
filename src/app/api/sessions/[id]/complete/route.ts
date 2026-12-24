import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { advanceRotationAfterPublish } from "@/lib/rotations/rotations";
import { completeSession } from "@/lib/sessions/startSession";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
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
    const result = await withTransaction(async (client) => {
      const { rows } = await client.query<{ editing_from_status: string | null }>(
        `SELECT editing_from_status::text
         FROM workouts
         WHERE id = $1::uuid AND user_id = $2::uuid`,
        [id, userId],
      );
      const editing = Boolean(rows[0]?.editing_from_status);
      const published = await completeSession(client, userId, id, status);
      if (published && !editing) {
        await advanceRotationAfterPublish(client, userId, id, published);
      }
      return { published, editing };
    });
    if (!result.published) {
      return NextResponse.json({ error: "Session not found or not active" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, status: result.published, editing: result.editing });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t publish";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
