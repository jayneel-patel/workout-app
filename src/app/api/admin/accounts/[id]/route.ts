import { NextResponse } from "next/server";
import { issueAdminReset, setAccountDisabled } from "@/lib/auth/accounts";
import { requireApiAdmin } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  let body: { action?: "disable" | "enable" | "reset" };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    if (body.action === "reset") {
      const code = await withTransaction((client) => issueAdminReset(client, auth.userId, id));
      return NextResponse.json({ ok: true, code });
    }
    if (body.action === "disable" || body.action === "enable") {
      await withTransaction((client) => setAccountDisabled(client, auth.userId, id, body.action === "disable"));
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t update that account";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
