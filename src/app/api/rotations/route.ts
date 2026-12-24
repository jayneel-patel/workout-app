import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { ensureActiveRotation, seedRotationFromHistory } from "@/lib/rotations/rotations";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  try {
    const rotation = await withTransaction((client) => ensureActiveRotation(client, userId));
    return NextResponse.json({ rotation });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t load rotation";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  try {
    const rotation = await withTransaction((client) =>
      seedRotationFromHistory(client, userId),
    );
    if (!rotation) {
      return NextResponse.json({ error: "Need plans and some history before a split can be built" }, { status: 400 });
    }
    return NextResponse.json({ rotation });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t rebuild rotation";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
