import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { ensureActiveRotation, seedRotationFromHistory } from "@/lib/rotations/rotations";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rotation = await withTransaction((client) => ensureActiveRotation(client, LOCAL_SEED_USER_ID));
    return NextResponse.json({ rotation });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t load rotation";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST() {
  try {
    const rotation = await withTransaction((client) =>
      seedRotationFromHistory(client, LOCAL_SEED_USER_ID),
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
