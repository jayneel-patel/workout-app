import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient, withTransaction } from "@/lib/db/client";
import { getOnboardingState, saveOnboarding, validateOnboardingAnswers } from "@/lib/onboarding/save";
import { estimateStartingLoads } from "@/lib/onboarding/estimateStarts";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const state = await withClient((client) => getOnboardingState(client, userId));
  return NextResponse.json(state);
}

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const answers = validateOnboardingAnswers(body);
    // Preview mode — return estimates without writing
    if ((body as { preview?: boolean }).preview) {
      return NextResponse.json({ answers, startingLoads: estimateStartingLoads(answers) });
    }
    const profile = await withTransaction((client) => saveOnboarding(client, userId, answers));
    return NextResponse.json(profile, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Onboarding failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
