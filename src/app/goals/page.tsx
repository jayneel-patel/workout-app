import { requirePageUserId } from "@/lib/auth/session";
import { withClient } from "@/lib/db/client";
import { tryDb } from "@/lib/db/queries";
import { listPickerExercises } from "@/lib/catalog/pickerCatalog";
import { listGoals } from "@/lib/goals/goals";
import { formatDay } from "@/lib/format/date";
import { nutritionEstimate } from "@/lib/nutrition/profile";
import { todayIso } from "@/lib/workouts/paths";
import { GoalForm, GoalStatusButton } from "./GoalForm";

export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const userId = await requirePageUserId();
  const result = await tryDb(() =>
    withClient(async (client) => {
      const today = todayIso();
      const food = await nutritionEstimate(client, userId, today);
      return {
        goals: await listGoals(client, userId, { today, foodPhase: food.phase }),
        exercises: await listPickerExercises(client, userId),
      };
    }),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="page-title text-3xl lg:text-4xl">Goals</h1>
        <p className="page-lede text-sm lg:text-base">
          Pick a lift, its setup, a weight, and the reps you want. A date is optional. If you leave it blank, the app estimates a day to aim for from recent sets and your food goal.
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <GoalForm exercises={result.data.exercises} />
          {result.data.goals.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">No goals yet.</p>
          ) : (
            <ul className="space-y-3">
              {result.data.goals.map((goal) => (
                <li key={goal.id} className="surface space-y-2 px-4 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-[var(--ink)]">
                        {goal.exerciseName}
                        {goal.variantName ? ` · ${goal.variantName}` : ""}
                      </p>
                      <p className="text-sm text-[var(--ink-muted)]">
                        {goal.targetValue} lb × {goal.targetReps ?? 1}
                        {goal.targetDate
                          ? ` · by ${formatDay(goal.targetDate)}`
                          : goal.estimatedDate
                            ? ` · aim for ${formatDay(goal.estimatedDate)}`
                            : ""}
                      </p>
                    </div>
                    <p className="text-sm text-[var(--accent)]">{goal.status === "achieved" ? "Hit" : goal.status}</p>
                  </div>
                  <p className="text-sm text-[var(--ink)]">
                    Now {goal.currentValue != null ? `${goal.currentValue} lb` : "no matching set yet"}
                    {goal.startValue != null ? ` · started at ${goal.startValue} lb` : ""}
                  </p>
                  {!goal.targetDate && goal.estimateNote ? (
                    <p className="text-sm text-[var(--ink-muted)]">{goal.estimateNote}</p>
                  ) : null}
                  {goal.status === "active" ? (
                    <div className="flex flex-wrap gap-2">
                      <GoalStatusButton goalId={goal.id} status="paused" />
                      <GoalStatusButton goalId={goal.id} status="abandoned" />
                    </div>
                  ) : goal.status === "paused" ? (
                    <GoalStatusButton goalId={goal.id} status="active" />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
