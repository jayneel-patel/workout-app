import { NextResponse } from "next/server";
import { regenerateRecoveryCodes } from "@/lib/auth/accounts";
import { requireApiUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  let body: { password?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const recoveryCodes = await withTransaction((client) =>
      regenerateRecoveryCodes(client, auth.userId, body.password ?? ""),
    );
    return NextResponse.json({ ok: true, recoveryCodes });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t make new recovery codes";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
