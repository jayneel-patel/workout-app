import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { createTemplate, listTemplates } from "@/lib/templates/templates";

export const dynamic = "force-dynamic";

export async function GET() {
  const templates = await withClient((client) => listTemplates(client, LOCAL_SEED_USER_ID));
  return NextResponse.json({ templates });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const template = await withClient((client) =>
      createTemplate(client, LOCAL_SEED_USER_ID, body as Parameters<typeof createTemplate>[2]),
    );
    return NextResponse.json(template, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create template";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
