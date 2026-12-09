import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { startSessionFromTemplate, type SessionLaunchStatus } from "@/lib/sessions/startSession";
import { todayIso } from "@/lib/workouts/paths";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: {
    templateId?: string;
    performedOn?: string;
    title?: string;
    status?: SessionLaunchStatus;
    variantOverrides?: { templateExerciseId?: string; position?: number; variantId: string | null }[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.templateId) {
    return NextResponse.json({ error: "templateId is required" }, { status: 400 });
  }

  try {
    const result = await withClient((client) =>
      startSessionFromTemplate(client, LOCAL_SEED_USER_ID, {
        templateId: body.templateId!,
        performedOn: body.performedOn ?? todayIso(),
        title: body.title,
        status: body.status,
        variantOverrides: body.variantOverrides,
      }),
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to start session";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
