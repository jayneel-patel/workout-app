import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  let body: { defaultIncrement?: number | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const increment =
    body.defaultIncrement == null || body.defaultIncrement === ("" as unknown)
      ? null
      : Number(body.defaultIncrement);
  if (increment != null && !(increment > 0)) {
    return NextResponse.json({ error: "Weight step should be above zero" }, { status: 400 });
  }

  const updated = await withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE exercises
       SET default_increment = $3, updated_at = now()
       WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
      [id, userId, increment],
    );
    return (rowCount ?? 0) > 0;
  });
  if (!updated) return NextResponse.json({ error: "Exercise not found" }, { status: 404 });
  return NextResponse.json({ ok: true, defaultIncrement: increment });
}
