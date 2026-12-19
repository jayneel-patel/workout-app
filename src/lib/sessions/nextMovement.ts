import type pg from "pg";
import { muscleGroupsFromTitle } from "../catalog/muscleGroups";

export interface NextMovementSuggestion {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string | null;
  reason: string;
}

function prettyMuscle(m: string): string {
  return m.replace(/_/g, " ");
}

function parseMuscleArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === "string" && x.length > 0);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().replace(/^\{|\}$/g, "");
    if (!trimmed) return [];
    return trimmed
      .split(",")
      .map((s) => s.trim().replace(/^"|"$/g, ""))
      .filter(Boolean);
  }
  return [];
}

/**
 * Recommend the next movement for an active workout based on:
 * 1. Exercises that historically follow or co-occur with today's exercises (especially the latest one).
 * 2. Under-served muscle groups from today's title / session focus.
 * Excludes anything already in today's workout (active or removed).
 */
export async function suggestNextMovements(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  limit = 5,
): Promise<NextMovementSuggestion[]> {
  const { rows: head } = await client.query<{
    title_raw: string | null;
    title_muscle_groups: string[] | string | null;
  }>(
    `SELECT title_raw, title_muscle_groups::text[] AS title_muscle_groups
     FROM workouts
     WHERE id = $1::uuid AND user_id = $2::uuid`,
    [workoutId, userId],
  );
  if (!head[0]) return [];

  const { rows: currentRows } = await client.query<{
    exercise_id: string;
    exercise_name: string;
    muscle: string | null;
    skipped_at: string | null;
    exercise_order: number;
  }>(
    `SELECT we.exercise_id::text, e.canonical_name AS exercise_name,
            e.primary_muscle_group::text AS muscle,
            we.skipped_at::text, we.exercise_order
     FROM workout_exercises we
     JOIN exercises e ON e.id = we.exercise_id
     WHERE we.workout_id = $1::uuid
     ORDER BY we.exercise_order ASC`,
    [workoutId],
  );

  const excludeIds = new Set(currentRows.map((r) => r.exercise_id));
  const activeRows = currentRows.filter((r) => !r.skipped_at);
  const activeIds = activeRows.map((r) => r.exercise_id);
  const lastActive = activeRows[activeRows.length - 1] ?? null;

  const storedTitleMuscles = parseMuscleArray(head[0].title_muscle_groups);
  const titleMuscles: string[] =
    storedTitleMuscles.length > 0
      ? storedTitleMuscles
      : muscleGroupsFromTitle(head[0].title_raw);

  const doneMuscleCounts = new Map<string, number>();
  for (const r of activeRows) {
    if (r.muscle && r.muscle !== "unclassified" && r.muscle !== "other") {
      doneMuscleCounts.set(r.muscle, (doneMuscleCounts.get(r.muscle) ?? 0) + 1);
    }
  }

  const targetMuscles = new Set<string>([
    ...titleMuscles.filter((m) => m !== "unclassified" && m !== "other"),
    ...doneMuscleCounts.keys(),
  ]);

  // Pull candidate catalog exercises (excluding ones already in this workout)
  const { rows: catalog } = await client.query<{
    id: string;
    name: string;
    muscle: string | null;
    uses: string;
  }>(
    `SELECT e.id::text, e.canonical_name AS name,
            e.primary_muscle_group::text AS muscle,
            count(we.id)::text AS uses
     FROM exercises e
     LEFT JOIN workout_exercises we ON we.exercise_id = e.id AND we.skipped_at IS NULL
     WHERE e.user_id = $1::uuid
       AND e.archived_at IS NULL
     GROUP BY e.id`,
    [userId],
  );

  // Co-occurrence & immediate-next-in-session counts from published workouts
  const coCounts = new Map<string, number>();
  const followCounts = new Map<string, number>();

  if (activeIds.length > 0) {
    const { rows: coRows } = await client.query<{ exercise_id: string; n: string }>(
      `SELECT we2.exercise_id::text, count(DISTINCT we2.workout_id)::text AS n
       FROM workout_exercises we1
       JOIN workout_exercises we2 ON we2.workout_id = we1.workout_id
       JOIN workouts w ON w.id = we1.workout_id
       WHERE w.user_id = $1::uuid
         AND w.id <> $2::uuid
         AND w.status NOT IN ('planned', 'skipped', 'in_progress')
         AND we1.skipped_at IS NULL
         AND we2.skipped_at IS NULL
         AND we1.exercise_id = ANY($3::uuid[])
         AND NOT (we2.exercise_id = ANY($3::uuid[]))
       GROUP BY we2.exercise_id`,
      [userId, workoutId, activeIds],
    );
    for (const r of coRows) coCounts.set(r.exercise_id, Number(r.n));
  }

  if (lastActive) {
    const { rows: followRows } = await client.query<{ exercise_id: string; n: string }>(
      `SELECT we2.exercise_id::text, count(DISTINCT we2.workout_id)::text AS n
       FROM workout_exercises we1
       JOIN workout_exercises we2
         ON we2.workout_id = we1.workout_id
        AND we2.exercise_order > we1.exercise_order
        AND we2.exercise_order <= we1.exercise_order + 2
       JOIN workouts w ON w.id = we1.workout_id
       WHERE w.user_id = $1::uuid
         AND w.id <> $2::uuid
         AND w.status NOT IN ('planned', 'skipped', 'in_progress')
         AND we1.skipped_at IS NULL
         AND we2.skipped_at IS NULL
         AND we1.exercise_id = $3::uuid
       GROUP BY we2.exercise_id`,
      [userId, workoutId, lastActive.exercise_id],
    );
    for (const r of followRows) followCounts.set(r.exercise_id, Number(r.n));
  }

  const maxCo = Math.max(1, ...coCounts.values());
  const maxFollow = Math.max(1, ...followCounts.values());
  const maxUses = Math.max(1, ...catalog.map((c) => Number(c.uses)));

  const scored: { item: NextMovementSuggestion; score: number }[] = [];

  for (const c of catalog) {
    if (excludeIds.has(c.id)) continue;
    const uses = Number(c.uses);
    const co = coCounts.get(c.id) ?? 0;
    const follow = followCounts.get(c.id) ?? 0;

    let score = 0;
    const reasons: string[] = [];

    if (follow > 0 && lastActive) {
      score += (follow / maxFollow) * 4.0;
      reasons.push(`often follows ${lastActive.exercise_name}`);
    }
    if (co > 0) {
      score += (co / maxCo) * 3.0;
      if (reasons.length === 0) reasons.push("commonly paired with today’s moves");
    }

    if (c.muscle && targetMuscles.has(c.muscle)) {
      const doneForMuscle = doneMuscleCounts.get(c.muscle) ?? 0;
      if (doneForMuscle === 0) {
        // Under-served muscle in today's stated split (e.g. Triceps on Chest + Triceps day)
        score += 3.2;
        reasons.push(`hits ${prettyMuscle(c.muscle)} (not trained yet today)`);
      } else {
        score += Math.max(0.4, 1.8 - doneForMuscle * 0.4);
        if (reasons.length === 0) reasons.push(`fits today’s ${prettyMuscle(c.muscle)} focus`);
      }
    }

    // Small popularity tiebreaker so real go-to movements beat obscure ones
    score += (uses / maxUses) * 0.9;

    if (score <= 0.1) continue;
    scored.push({
      score,
      item: {
        exerciseId: c.id,
        exerciseName: c.name,
        muscleGroup: c.muscle,
        reason: reasons.slice(0, 2).join(" · ") || "frequent in your history",
      },
    });
  }

  scored.sort((a, b) => b.score - a.score || a.item.exerciseName.localeCompare(b.item.exerciseName));
  return scored.slice(0, limit).map((s) => s.item);
}
