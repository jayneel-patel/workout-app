import Link from "next/link";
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
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Onboarding
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Starting profile
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          For new people (or a blank profile): answer a few gym questions and we estimate conservative first loads.
          Once you log sessions, history takes over.{" "}
          {result.ok && result.data.completed ? (
            <span className="text-[var(--ink)]">You already completed this — saving again will refresh estimates.</span>
          ) : null}
        </p>
        <Link href="/" className="text-sm text-[var(--accent)] hover:underline">
          ← Home
        </Link>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <OnboardingForm initial={initial} />
      )}
    </div>
  );
}
