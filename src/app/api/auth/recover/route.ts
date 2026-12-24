import { NextResponse } from "next/server";
import { recoverAccount } from "@/lib/auth/accounts";
import { createSession } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { identifier?: string; code?: string; newPassword?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await withTransaction((client) =>
      recoverAccount(client, {
        identifier: body.identifier ?? "",
        code: body.code ?? "",
        newPassword: body.newPassword ?? "",
      }),
    );
    await createSession(result.userId);
    return NextResponse.json({
      ok: true,
      next: result.onboardingCompleted ? "/" : "/onboarding",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t reset that password";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
