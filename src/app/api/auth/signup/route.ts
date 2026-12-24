import { NextResponse } from "next/server";
import { signUp } from "@/lib/auth/accounts";
import { createSession } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: {
    method?: "username" | "email";
    username?: string;
    email?: string;
    password?: string;
    displayName?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const method = body.method === "username" ? "username" : "email";
    const result = await withTransaction((client) =>
      signUp(client, {
        method,
        username: body.username ?? "",
        email: body.email ?? "",
        password: body.password ?? "",
        displayName: body.displayName ?? "",
      }),
    );
    await createSession(result.userId);
    return NextResponse.json({
      ok: true,
      recoveryCodes: result.recoveryCodes ?? [],
      next: result.onboardingCompleted ? "/" : "/onboarding",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t create that account";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
