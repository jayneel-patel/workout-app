import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { seedTemplatesFromHistory } from "@/lib/templates/seedFromHistory";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = await withClient((client) => seedTemplatesFromHistory(client, LOCAL_SEED_USER_ID));
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Seed failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
