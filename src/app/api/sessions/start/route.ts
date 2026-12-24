import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import {
  startSessionFromTemplate,
  type SessionExercisePlanItem,
  type SessionLaunchStatus,
} from "@/lib/sessions/startSession";
import { todayIso } from "@/lib/workouts/paths";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: {
    templateId?: string;
    performedOn?: string;
    title?: string;
    status?: SessionLaunchStatus;
    variantOverrides?: { templateExerciseId?: string; position?: number; variantId: string | null }[];
    exercisePlan?: SessionExercisePlanItem[];
    mergeSameDay?: boolean;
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
    const result = await withTransaction((client) =>
      startSessionFromTemplate(client, userId, {
        templateId: body.templateId!,
        performedOn: body.performedOn ?? todayIso(),
        title: body.title,
        status: body.status,
        variantOverrides: body.variantOverrides,
        exercisePlan: body.exercisePlan,
        mergeSameDay: body.mergeSameDay,
      }),
    );
    return NextResponse.json(result, { status: result.merged ? 200 : 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to start session";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
