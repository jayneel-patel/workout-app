import { requirePageUserId } from "@/lib/auth/session";
import { withClient } from "@/lib/db/client";
import { listWorkoutsInRange, tryDb } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";
import { foodByDayFromMetrics, macroLine, monthEndIso } from "@/lib/nutrition/calendarFood";
import { getDailyMetric, listDailyMetrics } from "@/lib/nutrition/metrics";
import { listMeals, mealDayTotals } from "@/lib/nutrition/meals";
import { nutritionEstimate } from "@/lib/nutrition/profile";
import { listTemplates } from "@/lib/templates/templates";
import { monthStartIso, nextMonthStartIso, parseYearMonth } from "@/lib/workouts/calendar";
import { isIsoDate, todayIso } from "@/lib/workouts/paths";
import { HistoryCalendar } from "../workouts/HistoryCalendar";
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
  searchParams: Promise<{ date?: string; month?: string }>;
}) {
  const userId = await requirePageUserId();
  const sp = await searchParams;
  const today = todayIso();
  const date = sp.date && isIsoDate(sp.date) ? sp.date : today;
  const yearMonth = parseYearMonth(sp.month, date);

  const result = await tryDb(() =>
    withClient(async (client) => {
      const workouts = await listWorkoutsInRange(
        userId,
        monthStartIso(yearMonth),
        nextMonthStartIso(yearMonth),
        client,
      );
      const templates = await listTemplates(client, userId);
      const metrics = await listDailyMetrics(
        client,
        userId,
        monthStartIso(yearMonth),
        monthEndIso(yearMonth),
      );
      return {
        day: await getDailyMetric(client, userId, date),
        meals: await listMeals(client, userId, date),
        estimate: await nutritionEstimate(client, userId, date),
        workouts,
        templates: templates.map((template) => ({
          id: template.id,
          name: template.name,
          exerciseCount: template.exerciseCount,
        })),
        metrics,
      };
    }),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="page-title text-3xl lg:text-4xl">Food</h1>
        <p className="page-lede text-sm lg:text-base">
          Your onboarding answers set the food plan. After that, log calories, and macros or weight when you have them. The target updates as weight and training change.
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <HistoryCalendar
            key={`${yearMonth}-${date}`}
            yearMonth={yearMonth}
            today={today}
            workouts={result.data.workouts}
            templates={result.data.templates}
            monthBasePath="/nutrition"
            foodByDay={foodByDayFromMetrics(yearMonth, result.data.metrics, result.data.estimate.target)}
            weightUnit={result.data.estimate.weightUnit}
            initialDay={date}
            selectDatePath="/nutrition"
          />
          <FoodDay date={date} data={result.data} />
        </>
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
        <p className="text-sm text-[var(--ink-muted)]">
          Finish quick setup first and this plan fills in from those answers. You can also enter the same details here.
        </p>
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
        {data.day && macroLine(data.day) ? (
          <p className="text-sm text-[var(--ink)]">Logged {macroLine(data.day)}</p>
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
        {estimate.outlook ? (
          <p className="text-sm text-[var(--ink-muted)]">
            If this plan stays in place for {estimate.outlook.horizonDays} days, weight moves to about{" "}
            {estimate.outlook.futureWeight} {estimate.weightUnit}. Daily use then becomes about {estimate.outlook.futureTdee},
            and the target updates to about {estimate.outlook.futureCalorieTarget}.
          </p>
        ) : null}
      </section>

      <DayLogForm
        key={date}
        date={date}
        day={data.day}
        weightUnit={estimate.weightUnit}
        lastWeight={estimate.weightUsed}
      />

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
