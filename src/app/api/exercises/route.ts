import { NextResponse } from "next/server";
import { createUserExercise } from "@/lib/catalog/createUserExercise";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { name?: string };
  try {
    body = (await req.json()) as { name?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const exercise = await withTransaction((client) =>
      createUserExercise(client, LOCAL_SEED_USER_ID, body.name ?? ""),
    );
    return NextResponse.json(exercise, { status: exercise.created ? 201 : 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t add that movement";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
