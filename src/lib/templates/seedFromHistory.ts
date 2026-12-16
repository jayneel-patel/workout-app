import type pg from "pg";
import type { MuscleGroup } from "../catalog/muscleGroups";
import { LOCAL_SEED_USER_ID } from "../db/seed";
import {
  formatSessionTitle,
  inferMusclesFromExercises,
  resolveSessionTitleStyle,
  type SessionTitleStyle,
} from "../sessions/naming";
import { createTemplate, listTemplates, type CreateTemplateInput } from "./templates";

export interface SeedTemplatesResult {
  created: { id: string; name: string; exerciseCount: number }[];
  skippedExisting: string[];
  style: SessionTitleStyle;
}

/**
 * Build starter templates from recent signed-off / completed history.
 * Uses the profile's title style (muscle list for seed user, PPL by default for others).
 * Names are inferred from title muscles or exercise primaries when the day never said "Push".
 */
export async function seedTemplatesFromHistory(
  client: pg.PoolClient,
  userId: string,
  opts?: { since?: string; limit?: number },
): Promise<SeedTemplatesResult> {
  const since = opts?.since ?? "2025-01-01";
  const limit = opts?.limit ?? 6;

  const { rows: prefRows } = await client.query<{ preferences: Record<string, unknown> }>(
    `SELECT preferences FROM users WHERE id = $1::uuid`,
    [userId],
  );
  const style = resolveSessionTitleStyle(prefRows[0]?.preferences, {
    isSeedUser: userId === LOCAL_SEED_USER_ID,
  });

  // Ensure seed user keeps muscle_list preference visible in DB
  if (userId === LOCAL_SEED_USER_ID) {
    await client.query(
      `UPDATE users
       SET preferences = preferences || jsonb_build_object('sessionTitleStyle', 'muscle_list'),
           updated_at = now()
       WHERE id = $1::uuid
         AND coalesce(preferences->>'sessionTitleStyle', '') = ''`,
      [userId],
    );
  }

  const { rows: sessions } = await client.query<{
    workout_id: string;
    title_raw: string | null;
    title_muscle_groups: MuscleGroup[] | null;
    exercise_id: string;
    exercise_name: string;
    variant_id: string | null;
    primary_muscle_group: MuscleGroup;
    exercise_order: number;
  }>(
    `SELECT w.id::text AS workout_id, w.title_raw, w.title_muscle_groups,
            e.id::text AS exercise_id, e.canonical_name AS exercise_name,
            we.variant_id::text, e.primary_muscle_group, we.exercise_order
     FROM workouts w
     JOIN workout_exercises we ON we.workout_id = w.id
     JOIN exercises e ON e.id = we.exercise_id
     LEFT JOIN import_batches b ON b.id = w.import_batch_id
     WHERE w.user_id = $1::uuid
       AND w.performed_on >= $2::date
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND e.archived_at IS NULL
       AND (
         w.source IN ('manual', 'template')
         OR b.validation_status = 'signed_off'
       )
     ORDER BY w.performed_on DESC, we.exercise_order`,
    [userId, since],
  );

  // Group by workout, then bucket by canonical template name
  const byWorkout = new Map<
    string,
    {
      titleRaw: string | null;
      titleMuscles: MuscleGroup[];
      exercises: {
        exerciseId: string;
        exerciseName: string;
        variantId: string | null;
        primary: MuscleGroup;
        order: number;
      }[];
    }
  >();

  for (const row of sessions) {
    let bucket = byWorkout.get(row.workout_id);
    if (!bucket) {
      bucket = {
        titleRaw: row.title_raw,
        titleMuscles: row.title_muscle_groups ?? [],
        exercises: [],
      };
      byWorkout.set(row.workout_id, bucket);
    }
    bucket.exercises.push({
      exerciseId: row.exercise_id,
      exerciseName: row.exercise_name,
      variantId: row.variant_id,
      primary: row.primary_muscle_group,
      order: row.exercise_order,
    });
  }

  type Agg = {
    name: string;
    count: number;
    // exerciseId -> { count, variant votes }
    moves: Map<string, { name: string; n: number; variants: Map<string, number> }>;
  };
  const aggregates = new Map<string, Agg>();

  for (const session of byWorkout.values()) {
    if (session.exercises.length < 2) continue;
    const muscles =
      session.titleMuscles.length > 0
        ? session.titleMuscles
        : inferMusclesFromExercises(session.exercises.map((e) => e.primary));
    const name = formatSessionTitle(muscles, style, { titleRaw: session.titleRaw });
    const key = name.toLowerCase();
    let agg = aggregates.get(key);
    if (!agg) {
      agg = { name, count: 0, moves: new Map() };
      aggregates.set(key, agg);
    }
    agg.count += 1;
    for (const ex of session.exercises) {
      let move = agg.moves.get(ex.exerciseId);
      if (!move) {
        move = { name: ex.exerciseName, n: 0, variants: new Map() };
        agg.moves.set(ex.exerciseId, move);
      }
      move.n += 1;
      if (ex.variantId) {
        move.variants.set(ex.variantId, (move.variants.get(ex.variantId) ?? 0) + 1);
      }
    }
  }

  const ranked = [...aggregates.values()].sort((a, b) => b.count - a.count).slice(0, limit);
  const existing = await listTemplates(client, userId);
  const existingNames = new Set(existing.map((t) => t.name.toLowerCase()));

  const created: SeedTemplatesResult["created"] = [];
  const skippedExisting: string[] = [];

  for (const agg of ranked) {
    if (existingNames.has(agg.name.toLowerCase())) {
      skippedExisting.push(agg.name);
      continue;
    }
    // Top exercises that appeared in ≥30% of sessions in this bucket (min 2)
    const threshold = Math.max(2, Math.ceil(agg.count * 0.3));
    const moves = [...agg.moves.entries()]
      .filter(([, m]) => m.n >= threshold)
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 8);

    if (moves.length < 2) continue;

    const input: CreateTemplateInput = {
      name: agg.name,
      notes: `Seeded from ${agg.count} recent sessions (${style})`,
      exercises: moves.map(([exerciseId, m]) => {
        let bestVariant: string | null = null;
        let bestN = 0;
        for (const [vid, n] of m.variants) {
          if (n > bestN) {
            bestVariant = vid;
            bestN = n;
          }
        }
        return {
          exerciseId,
          variantId: bestVariant,
          defaultSets: 3,
          targetRepsMin: 8,
          targetRepsMax: 12,
        };
      }),
    };

    const detail = await createTemplate(client, userId, input);
    existingNames.add(detail.name.toLowerCase());
    created.push({
      id: detail.id,
      name: detail.name,
      exerciseCount: detail.exerciseCount,
    });
  }

  return { created, skippedExisting, style };
}
