import { NextResponse } from "next/server";
import { logIn } from "@/lib/auth/accounts";
import { createSession } from "@/lib/auth/session";
import { withClient } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { identifier?: string; email?: string; password?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await withClient((client) =>
      logIn(client, {
        identifier: body.identifier ?? body.email ?? "",
        password: body.password ?? "",
      }),
    );
    await createSession(result.userId);
    return NextResponse.json({
      ok: true,
      next: result.onboardingCompleted ? "/" : "/onboarding",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t sign in";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
