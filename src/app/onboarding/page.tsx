import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { getOnboardingState } from "@/lib/onboarding/save";
import type { OnboardingAnswers } from "@/lib/onboarding/types";
import { OnboardingForm } from "./OnboardingForm";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const result = await tryDb(() =>
    withClient((client) => getOnboardingState(client, LOCAL_SEED_USER_ID)),
  );

  const initial =
    result.ok && result.data.preferences?.onboarding
      ? (result.data.preferences.onboarding as OnboardingAnswers)
      : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-2">
        <h1 className="page-title text-3xl lg:text-4xl">Quick setup</h1>
        <p className="page-lede text-sm lg:text-base">
          A few questions so first workouts have sensible starting weights. You can change this anytime.
          {result.ok && result.data.completed ? " You’re already set — saving updates your estimates." : ""}
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">Couldn’t load your profile right now.</p>
      ) : (
        <div className="surface p-5 sm:p-6">
          <OnboardingForm initial={initial} />
        </div>
      )}
    </div>
  );
}
