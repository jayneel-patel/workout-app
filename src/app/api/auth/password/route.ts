import { NextResponse } from "next/server";
import { changePassword } from "@/lib/auth/accounts";
import { createSession, requireApiUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  let body: { currentPassword?: string; newPassword?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    await withTransaction((client) =>
      changePassword(client, auth.userId, {
        currentPassword: body.currentPassword ?? "",
        newPassword: body.newPassword ?? "",
      }),
    );
    await createSession(auth.userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t change the password";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
