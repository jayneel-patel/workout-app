import type pg from "pg";
import { estimateLiftGoalDate } from "./estimate";

export type GoalType = "lift_weight" | "lift_reps";
export type GoalStatus = "active" | "achieved" | "paused" | "abandoned";

export interface GoalRow {
  id: string;
  goalType: GoalType;
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  targetValue: number;
  targetUnit: string;
  targetReps: number | null;
  startValue: number | null;
  currentValue: number | null;
  targetDate: string | null;
  estimatedDate: string | null;
  estimateNote: string | null;
  status: GoalStatus;
}

async function observedBest(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
  variantId: string | null,
  goalType: GoalType,
  targetReps: number | null,
  targetWeight: number | null,
): Promise<number | null> {
  if (goalType === "lift_weight") {
    const { rows } = await client.query<{ best: string | null }>(
      `SELECT max(ws.weight_logged)::text AS best
       FROM workout_sets ws
       JOIN workout_exercises we ON we.id = ws.workout_exercise_id
       JOIN workouts w ON w.id = we.workout_id
       WHERE w.user_id = $1::uuid
         AND we.exercise_id = $2::uuid
         AND ($3::uuid IS NULL OR we.variant_id = $3::uuid)
         AND w.status NOT IN ('planned', 'skipped', 'in_progress')
         AND we.skipped_at IS NULL
         AND ws.segment_index = 1
         AND ws.weight_logged IS NOT NULL
         AND ($4::int IS NULL OR ws.reps >= $4::int)`,
      [userId, exerciseId, variantId, targetReps],
    );
    return rows[0]?.best != null ? Number(rows[0].best) : null;
  }

  const { rows } = await client.query<{ best: string | null }>(
    `SELECT max(ws.reps)::text AS best
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid
       AND we.exercise_id = $2::uuid
       AND ($3::uuid IS NULL OR we.variant_id = $3::uuid)
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND we.skipped_at IS NULL
       AND ws.segment_index = 1
       AND ws.reps IS NOT NULL
       AND ($4::numeric IS NULL OR ws.weight_logged >= $4::numeric)`,
    [userId, exerciseId, variantId, targetWeight],
  );
  return rows[0]?.best != null ? Number(rows[0].best) : null;
}

async function liftHistory(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
  variantId: string | null,
  targetReps: number | null,
): Promise<{ date: string; value: number }[]> {
  const { rows } = await client.query<{ performed_on: string; best: string }>(
    `SELECT w.performed_on::text, max(ws.weight_logged)::text AS best
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid
       AND we.exercise_id = $2::uuid
       AND ($3::uuid IS NULL OR we.variant_id = $3::uuid)
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND we.skipped_at IS NULL
       AND ws.segment_index = 1
       AND ws.weight_logged IS NOT NULL
       AND ($4::int IS NULL OR ws.reps >= $4::int)
     GROUP BY w.performed_on
     ORDER BY w.performed_on ASC`,
    [userId, exerciseId, variantId, targetReps],
  );
  return rows.map((row) => ({ date: row.performed_on, value: Number(row.best) }));
}

export async function listGoals(
  client: pg.PoolClient,
  userId: string,
  opts?: { today?: string; foodPhase?: "cut" | "maintain" | "gain" | null },
): Promise<GoalRow[]> {
  const { rows } = await client.query<{
    id: string;
    goal_type: GoalType;
    exercise_id: string;
    exercise_name: string;
    variant_id: string | null;
    variant_name: string | null;
    target_value: string;
    target_unit: string;
    target_reps: number | null;
    start_value: string | null;
    target_date: string | null;
    status: GoalStatus;
  }>(
    `SELECT g.id::text, g.goal_type::text, g.exercise_id::text, e.canonical_name AS exercise_name,
            g.variant_id::text, v.name AS variant_name, g.target_value::text, g.target_unit::text,
            g.target_reps, g.start_value::text, g.target_date::text, g.status::text
     FROM fitness_goals g
     JOIN exercises e ON e.id = g.exercise_id
     LEFT JOIN exercise_variants v ON v.id = g.variant_id
     WHERE g.user_id = $1::uuid
     ORDER BY CASE g.status WHEN 'active' THEN 0 ELSE 1 END, g.created_at DESC`,
    [userId],
  );

  const goals: GoalRow[] = [];
  for (const row of rows) {
    const current = await observedBest(
      client,
      userId,
      row.exercise_id,
      row.variant_id,
      row.goal_type,
      row.goal_type === "lift_weight" ? row.target_reps : null,
      row.goal_type === "lift_reps" ? Number(row.target_value) : null,
    );
    const target =
      row.goal_type === "lift_weight" ? Number(row.target_value) : Number(row.target_reps ?? row.target_value);
    const status = row.status === "active" && current != null && current >= target ? "achieved" : row.status;
    let estimatedDate: string | null = row.target_date;
    let estimateNote: string | null = row.target_date ? "Date you set." : null;
    if (!row.target_date && row.goal_type === "lift_weight" && opts?.today) {
      const history = await liftHistory(
        client,
        userId,
        row.exercise_id,
        row.variant_id,
        row.target_reps,
      );
      const { rows: incrementRows } = await client.query<{ default_increment: string | null }>(
        `SELECT default_increment::text FROM exercises WHERE id = $1::uuid`,
        [row.exercise_id],
      );
      const estimate = estimateLiftGoalDate({
        today: opts.today,
        current,
        target: Number(row.target_value),
        points: history,
        foodPhase: opts.foodPhase ?? null,
        increment: incrementRows[0]?.default_increment != null ? Number(incrementRows[0].default_increment) : null,
      });
      estimatedDate = estimate.date;
      estimateNote = estimate.note;
    }
    goals.push({
      id: row.id,
      goalType: row.goal_type,
      exerciseId: row.exercise_id,
      exerciseName: row.exercise_name,
      variantId: row.variant_id,
      variantName: row.variant_name,
      targetValue: Number(row.target_value),
      targetUnit: row.target_unit,
      targetReps: row.target_reps,
      startValue: row.start_value != null ? Number(row.start_value) : null,
      currentValue: current,
      targetDate: row.target_date,
      estimatedDate,
      estimateNote,
      status,
    });
  }
  return goals;
}

export async function createGoal(
  client: pg.PoolClient,
  userId: string,
  input: {
    goalType?: GoalType;
    exerciseId: string;
    variantId?: string | null;
    targetValue: number;
    targetReps?: number | null;
    targetDate?: string | null;
  },
): Promise<GoalRow> {
  const goalType = input.goalType === "lift_reps" ? "lift_reps" : "lift_weight";
  if (!(input.targetValue > 0)) throw new Error("Set a target above zero");
  const { rows: owned } = await client.query<{ id: string }>(
    `SELECT id::text FROM exercises WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
    [input.exerciseId, userId],
  );
  if (!owned[0]) throw new Error("Exercise not found");
  if (input.variantId) {
    const { rows: variant } = await client.query<{ id: string }>(
      `SELECT id::text FROM exercise_variants
       WHERE id = $1::uuid AND exercise_id = $2::uuid AND user_id = $3::uuid`,
      [input.variantId, input.exerciseId, userId],
    );
    if (!variant[0]) throw new Error("That setup does not belong to this movement");
  }

  const targetReps = goalType === "lift_weight" ? (input.targetReps ?? 1) : Math.round(input.targetValue);
  const start = await observedBest(
    client,
    userId,
    input.exerciseId,
    input.variantId ?? null,
    goalType,
    goalType === "lift_weight" ? targetReps : null,
    goalType === "lift_reps" ? input.targetValue : null,
  );

  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO fitness_goals (
       user_id, goal_type, exercise_id, variant_id, target_value, target_unit,
       target_reps, start_value, target_date, status
     ) VALUES (
       $1::uuid, $2::goal_type, $3::uuid, $4::uuid, $5, $6::goal_unit,
       $7, $8, $9::date, 'active'
     ) RETURNING id::text`,
    [
      userId,
      goalType,
      input.exerciseId,
      input.variantId ?? null,
      input.targetValue,
      goalType === "lift_reps" ? "reps" : "lb",
      targetReps,
      start,
      input.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate) ? input.targetDate : null,
    ],
  );

  const goals = await listGoals(client, userId);
  const created = goals.find((goal) => goal.id === rows[0]!.id);
  if (!created) throw new Error("Couldn’t save goal");
  return created;
}

export async function setGoalStatus(
  client: pg.PoolClient,
  userId: string,
  goalId: string,
  status: GoalStatus,
): Promise<void> {
  const { rowCount } = await client.query(
    `UPDATE fitness_goals SET status = $3::goal_status, updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid`,
    [goalId, userId, status],
  );
  if (!rowCount) throw new Error("Goal not found");
}
