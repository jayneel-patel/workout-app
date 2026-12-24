import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { seedTemplatesFromHistory } from "@/lib/templates/seedFromHistory";

export const dynamic = "force-dynamic";

export async function POST() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  try {
    const result = await withClient((client) => seedTemplatesFromHistory(client, userId));
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Seed failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
