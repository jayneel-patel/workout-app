import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { getOnboardingState, saveOnboarding, validateOnboardingAnswers } from "@/lib/onboarding/save";
import { estimateStartingLoads } from "@/lib/onboarding/estimateStarts";

export const dynamic = "force-dynamic";

export async function GET() {
  const state = await withClient((client) => getOnboardingState(client, LOCAL_SEED_USER_ID));
  return NextResponse.json(state);
}

export async function POST(req: Request) {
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
    const profile = await withClient((client) => saveOnboarding(client, LOCAL_SEED_USER_ID, answers));
    return NextResponse.json(profile, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Onboarding failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
