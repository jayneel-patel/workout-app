import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";
import { getDailyMetric, listDailyMetrics } from "@/lib/nutrition/metrics";
import { listMeals, mealDayTotals } from "@/lib/nutrition/meals";
import { nutritionEstimate } from "@/lib/nutrition/profile";
import { addDaysIso, isIsoDate, todayIso } from "@/lib/workouts/paths";
import { DayLogForm, ImportForms, MealForm, MealList } from "./NutritionForms";
import { FOOD_GOALS } from "@/lib/nutrition/plan";
import { AdjustPlanForm, SetupForm } from "./SetupForm";

export const dynamic = "force-dynamic";

const PHASE_LABEL = {
  cut: "Cutting",
  maintain: "Holding",
  gain: "Building",
} as const;

export default async function NutritionPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const sp = await searchParams;
  const date = sp.date && isIsoDate(sp.date) ? sp.date : todayIso();

  const result = await tryDb(() =>
    withClient(async (client) => ({
      day: await getDailyMetric(client, LOCAL_SEED_USER_ID, date),
      meals: await listMeals(client, LOCAL_SEED_USER_ID, date),
      week: await listDailyMetrics(client, LOCAL_SEED_USER_ID, addDaysIso(date, -6), date),
      estimate: await nutritionEstimate(client, LOCAL_SEED_USER_ID, date),
    })),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="page-title text-3xl lg:text-4xl">Food</h1>
        <p className="page-lede text-sm lg:text-base">
          Set the plan once. After that, log calories, and weight when you have it. The target and goal date update from those days.
        </p>
      </div>

      <form className="flex flex-wrap items-end gap-3" action="/nutrition">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Date</span>
          <input
            type="date"
            name="date"
            defaultValue={date}
            className="block min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3 text-[var(--ink)]"
          />
        </label>
        <button type="submit" className="btn-secondary">
          Open day
        </button>
      </form>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <FoodDay date={date} data={result.data} />
      )}
    </div>
  );
}

function FoodDay({
  date,
  data,
}: {
  date: string;
  data: {
    day: Awaited<ReturnType<typeof getDailyMetric>>;
    meals: Awaited<ReturnType<typeof listMeals>>;
    week: Awaited<ReturnType<typeof listDailyMetrics>>;
    estimate: Awaited<ReturnType<typeof nutritionEstimate>>;
  };
}) {
  const mealCalories = mealDayTotals(data.meals).calories;
  const eaten = data.day?.calories ?? mealCalories;
  const target = data.estimate.target;
  const remaining = target != null && eaten != null ? target - eaten : null;
  const estimate = data.estimate;

  if (!estimate.profile) {
    return (
      <section className="surface space-y-3 p-4">
        <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Food setup</h2>
        <SetupForm profile={null} />
      </section>
    );
  }

  return (
    <>
      <section className="surface space-y-3 p-4">
        <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">{formatDay(date)}</h2>
        {target != null ? (
          <dl className="grid grid-cols-3 gap-3">
            <Stat label="Target" value={`${target}`} />
            <Stat label="Eaten" value={eaten != null ? `${eaten}` : "—"} />
            <Stat label="Left" value={remaining != null ? `${remaining}` : "—"} />
          </dl>
        ) : (
          <p className="text-sm text-[var(--ink-muted)]">A calorie target needs the food setup.</p>
        )}
        {estimate.proteinG != null && estimate.fatG != null && estimate.carbG != null ? (
          <p className="text-sm text-[var(--ink)]">
            Protein {estimate.proteinG} g · fat about {estimate.fatG} g · carbs about {estimate.carbG} g
          </p>
        ) : null}
        <p className="text-sm text-[var(--ink-muted)]">
          {FOOD_GOALS.find((goal) => goal.id === estimate.profile?.goal)?.label ?? "Plan"}
          {estimate.profile && estimate.profile.goal !== "health"
            ? ` · ${estimate.profile.intensity === "easy" ? "Easy" : estimate.profile.intensity === "faster" ? "Faster" : "Steady"}`
            : ""}
          {estimate.phase ? ` · ${PHASE_LABEL[estimate.phase]}` : ""}
          {estimate.phaseWeight != null ? ` toward ${estimate.phaseWeight} ${estimate.weightUnit}` : ""}
          {estimate.learnedTdee != null
            ? estimate.loggedTdee != null
              ? ` · expenditure about ${estimate.learnedTdee}, updated from logged days`
              : ` · expenditure about ${estimate.learnedTdee} from setup and training`
            : ""}
          {estimate.weightUsed != null
            ? ` · using ${estimate.weightUsed} ${estimate.weightUnit}${
                estimate.weightSource === "setup"
                  ? " from setup"
                  : estimate.lastWeighIn
                    ? ` from ${formatDay(estimate.lastWeighIn)}`
                    : ""
              }`
            : ""}
          {estimate.trainedToday ? " · trained today" : ""}
          .
        </p>
        {estimate.bmr != null &&
        estimate.target === estimate.bmr &&
        estimate.profile?.overrides.calorieTarget == null &&
        estimate.phase === "cut" ? (
          <p className="text-sm text-[var(--ink-muted)]">
            This pace would go below the resting estimate, so the target stays at {estimate.bmr}.
          </p>
        ) : null}
        {estimate.prediction ? (
          <p className="text-sm text-[var(--ink)]">
            {estimate.prediction.date && estimate.prediction.weeks
              ? `On this pace, the current phase target lands around ${formatDay(estimate.prediction.date)}.`
              : estimate.prediction.note}
            {estimate.prediction.date && estimate.prediction.weeks ? ` ${estimate.prediction.note}` : ""}
          </p>
        ) : null}
      </section>

      <DayLogForm date={date} day={data.day} weightUnit={estimate.weightUnit} lastWeight={estimate.weightUsed} />

      {data.week.length ? (
        <section className="space-y-2">
          <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Last 7 days</h2>
          <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
            {data.week.map((day) => (
              <li key={day.metricDate} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span className="text-[var(--ink-muted)]">{formatDay(day.metricDate)}</span>
                <span className="tabular-nums text-[var(--ink)]">
                  {day.calories != null ? `${day.calories} kcal` : "No calories logged"}
                  {day.morningWeight != null ? ` · ${day.morningWeight} ${estimate.weightUnit}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <details className="surface p-4">
        <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">Add foods instead of one total</summary>
        <div className="mt-4 space-y-3">
          <MealForm date={date} />
          <MealList meals={data.meals} />
          {mealCalories != null && data.day?.calories == null ? (
            <p className="text-sm text-[var(--ink-muted)]">Foods add up to {mealCalories} kcal, and that is the eaten total until you save a day total.</p>
          ) : null}
        </div>
      </details>

      <details className="surface p-4">
        <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">Adjust the numbers</summary>
        <div className="mt-4">
          <AdjustPlanForm
            profile={estimate.profile}
            target={estimate.target}
            proteinG={estimate.proteinG}
            fatG={estimate.fatG}
            carbG={estimate.carbG}
            automatic={estimate.automatic}
          />
        </div>
      </details>

      <details className="surface p-4">
        <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">Goal and imports</summary>
        <div className="mt-4 space-y-4">
          <SetupForm profile={estimate.profile} />
          <ImportForms />
        </div>
      </details>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</dt>
      <dd className="mt-1 font-[family-name:var(--font-sora)] text-2xl font-semibold tabular-nums text-[var(--ink)]">{value}</dd>
    </div>
  );
}
