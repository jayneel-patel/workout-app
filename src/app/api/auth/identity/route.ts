import { NextResponse } from "next/server";
import { addIdentity } from "@/lib/auth/accounts";
import { requireApiUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  let body: { kind?: "username" | "email"; value?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const kind = body.kind === "username" ? "username" : "email";
    await withTransaction((client) => addIdentity(client, auth.userId, { kind, value: body.value ?? "" }));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save that login";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
