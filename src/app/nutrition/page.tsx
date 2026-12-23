import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";
import { listMeasurements } from "@/lib/nutrition/measurements";
import { getDailyMetric } from "@/lib/nutrition/metrics";
import { listMeals, mealDayTotals } from "@/lib/nutrition/meals";
import { nutritionEstimate } from "@/lib/nutrition/profile";
import { isIsoDate, todayIso } from "@/lib/workouts/paths";
import {
  DayForm,
  MealForm,
  MealList,
  MeasurementForm,
  MfpImportForm,
  SettingsForm,
} from "./NutritionForms";

export const dynamic = "force-dynamic";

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
      measurements: await listMeasurements(client, LOCAL_SEED_USER_ID),
      estimate: await nutritionEstimate(client, LOCAL_SEED_USER_ID, date),
    })),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="page-title text-3xl lg:text-4xl">Food</h1>
        <p className="page-lede text-sm lg:text-base">
          Log weight, meals, and measurements. Calorie targets are estimates from your profile and logged days.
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
        <>
          <section className="surface space-y-2 p-4">
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
              {formatDay(date)}
            </h2>
            {result.data.estimate.target != null ? (
              <p className="text-sm text-[var(--ink)]">
                Estimated target {result.data.estimate.target} kcal
                {result.data.estimate.loggedTdee != null
                  ? ` · from logged intake and weight, about ${result.data.estimate.loggedTdee} kcal`
                  : result.data.estimate.formulaTdee != null
                    ? ` · formula estimate ${result.data.estimate.formulaTdee} kcal`
                    : ""}
              </p>
            ) : (
              <p className="text-sm text-[var(--ink-muted)]">
                A calorie estimate needs {result.data.estimate.missing.join(", ") || "more logged days"}.
              </p>
            )}
            {mealDayTotals(result.data.meals).calories != null ? (
              <p className="text-sm text-[var(--ink-muted)]">
                Meals add up to {mealDayTotals(result.data.meals).calories} kcal. The day total stays whatever you save above.
              </p>
            ) : null}
          </section>

          <SettingsForm settings={result.data.estimate.settings} />
          <DayForm date={date} day={result.data.day} weightUnit={result.data.estimate.weightUnit} />
          <MealForm date={date} />
          <MealList meals={result.data.meals} />
          <MeasurementForm date={date} />
          {result.data.measurements.length ? (
            <ul className="space-y-2">
              {result.data.measurements.map((item) => (
                <li key={item.id} className="text-sm text-[var(--ink-muted)]">
                  {formatDay(item.measuredOn)} · {item.site} · {item.valueCm} cm
                </li>
              ))}
            </ul>
          ) : null}
          <MfpImportForm />
        </>
      )}
    </div>
  );
}
