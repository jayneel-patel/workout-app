import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { createUserExercise } from "@/lib/catalog/createUserExercise";
import { withTransaction } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: { name?: string };
  try {
    body = (await req.json()) as { name?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const exercise = await withTransaction((client) =>
      createUserExercise(client, userId, body.name ?? ""),
    );
    return NextResponse.json(exercise, { status: exercise.created ? 201 : 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t add that movement";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
