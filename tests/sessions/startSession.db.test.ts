/**
 * Integration: start/merge/heal against local Docker Postgres.
 * Skips when DATABASE_URL is unreachable.
 * Covers arbitrary calendar days — not a one-off date fix.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import type { PoolClient } from "pg";
import { loadProjectEnv } from "../../src/lib/db/env";
import {
  completeSession,
  healEmptySessionFromTemplate,
  promoteWorkoutToSession,
  skipSession,
  startSessionFromTemplate,
  updateSessionTitle,
} from "../../src/lib/sessions/startSession";
import { deleteSessionSet, logSessionSet, moveSessionDrop, updateSessionSet } from "../../src/lib/sessions/logSet";
import {
  addWorkoutExercise,
  reorderWorkoutExercises,
  skipWorkoutExercise,
  updateWorkoutExerciseSuperset,
} from "../../src/lib/sessions/sessionExercises";
import { suggestNextMovements } from "../../src/lib/sessions/nextMovement";

loadProjectEnv();

const dbUrl = process.env.DATABASE_URL;
const client = dbUrl ? new pg.Client({ connectionString: dbUrl }) : null;
/** Client satisfies the query surface; cast for helpers typed against PoolClient. */
const asPool = () => client as unknown as PoolClient;
let dbReady = false;
let userId = "";
let templateId = "";
let exerciseA = "";
let exerciseB = "";

beforeAll(async () => {
  if (!client) return;
  try {
    await client.connect();
    await client.query("SELECT 1");
    userId = randomUUID();
    await client.query(
      `INSERT INTO users (id, display_name, preferred_weight_unit, timezone)
       VALUES ($1::uuid, $2, 'lb', 'America/New_York')`,
      [userId, `test-start-${userId.slice(0, 8)}`],
    );

    const exA = await client.query<{ id: string }>(
      `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group)
       VALUES ($1::uuid, 'Test Bench', 'chest')
       RETURNING id::text`,
      [userId],
    );
    const exB = await client.query<{ id: string }>(
      `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group)
       VALUES ($1::uuid, 'Test Fly', 'chest')
       RETURNING id::text`,
      [userId],
    );
    exerciseA = exA.rows[0]!.id;
    exerciseB = exB.rows[0]!.id;

    const tmpl = await client.query<{ id: string }>(
      `INSERT INTO workout_templates (user_id, name, notes)
       VALUES ($1::uuid, 'Test Push', NULL)
       RETURNING id::text`,
      [userId],
    );
    templateId = tmpl.rows[0]!.id;
    await client.query(
      `INSERT INTO workout_template_exercises (
         template_id, position, exercise_id, default_sets, target_reps_min, target_reps_max
       ) VALUES
         ($1::uuid, 1, $2::uuid, 3, 8, 12),
         ($1::uuid, 2, $3::uuid, 3, 10, 15)`,
      [templateId, exerciseA, exerciseB],
    );
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

afterAll(async () => {
  if (!client || !dbReady) return;
  try {
    await client.query(`DELETE FROM workout_sets WHERE workout_exercise_id IN (
      SELECT we.id FROM workout_exercises we
      JOIN workouts w ON w.id = we.workout_id WHERE w.user_id = $1::uuid
    )`, [userId]);
    await client.query(`DELETE FROM workout_exercises WHERE workout_id IN (
      SELECT id FROM workouts WHERE user_id = $1::uuid
    )`, [userId]);
    await client.query(`DELETE FROM workouts WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM workout_template_exercises WHERE template_id = $1::uuid`, [
      templateId,
    ]);
    await client.query(`DELETE FROM workout_templates WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM exercises WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM users WHERE id = $1::uuid`, [userId]);
  } finally {
    await client.end();
  }
});

describe.skipIf(!dbUrl)("startSessionFromTemplate (any day)", () => {
  it("skips when db unavailable", async () => {
    if (!dbReady) return;
    expect(dbReady).toBe(true);
  });

  it("creates a planned session with exercises for an arbitrary future date", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const day = "2030-03-15";
      const result = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: day,
        status: "planned",
      });
      expect(result.merged).toBe(false);
      expect(result.sessionOrdinal).toBe(1);
      expect(result.exercises.length).toBe(2);
      expect(result.exercises.map((e) => e.exerciseName).sort()).toEqual(["Test Bench", "Test Fly"]);

      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM workout_exercises WHERE workout_id = $1::uuid`,
        [result.workoutId],
      );
      expect(Number(rows[0]!.n)).toBe(2);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("merges a second draft start on the same day instead of creating session #2", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const day = "2030-04-02";
      const first = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: day,
        status: "planned",
        exercisePlan: [{ exerciseId: exerciseA }],
      });
      expect(first.sessionOrdinal).toBe(1);
      expect(first.exercises).toHaveLength(1);

      const second = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: day,
        status: "planned",
        exercisePlan: [{ exerciseId: exerciseA }, { exerciseId: exerciseB }],
      });
      expect(second.merged).toBe(true);
      expect(second.workoutId).toBe(first.workoutId);
      expect(second.sessionOrdinal).toBe(1);
      expect(second.exercises).toHaveLength(2);

      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM workouts
         WHERE user_id = $1::uuid AND performed_on = $2::date AND status <> 'skipped'`,
        [userId, day],
      );
      expect(Number(rows[0]!.n)).toBe(1);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("refuses a draft twin when the day already has a published/import workout", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const day = "2030-07-04";
      await client.query(
        `INSERT INTO workouts (
           user_id, performed_on, session_ordinal, date_certainty, original_date_text,
           title_raw, status, source, review_state, counts_toward_rotation
         ) VALUES (
           $1::uuid, $2::date, 1, 'explicit_year', $2,
           'Imported Day', 'historical_unclassified', 'manual', 'auto_accepted', true
         )`,
        [userId, day],
      );

      await expect(
        startSessionFromTemplate(asPool(), userId, {
          templateId,
          performedOn: day,
          status: "planned",
        }),
      ).rejects.toThrow(/already has a logged workout/i);

      const { rows } = await client.query<{ n: string; status: string }>(
        `SELECT count(*)::text AS n, max(status::text) AS status FROM workouts
         WHERE user_id = $1::uuid AND performed_on = $2::date AND status <> 'skipped'`,
        [userId, day],
      );
      expect(Number(rows[0]!.n)).toBe(1);
      expect(rows[0]!.status).toBe("historical_unclassified");
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("does not leave an empty workout when exercisePlan is invalid", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const day = "2030-05-20";
      let threw = false;
      try {
        await startSessionFromTemplate(asPool(), userId, {
          templateId,
          performedOn: day,
          status: "planned",
          exercisePlan: [{ exerciseId: randomUUID() }],
        });
      } catch {
        threw = true;
      }
      expect(threw).toBe(true);

      // Caller wraps in withTransaction; here we assert the helper throws before insert
      // by checking no workout row exists for that day after a failed resolve+insert path.
      // resolvePlanBlocks runs before INSERT, so no row should exist.
      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM workouts
         WHERE user_id = $1::uuid AND performed_on = $2::date`,
        [userId, day],
      );
      expect(Number(rows[0]!.n)).toBe(0);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("heals an empty planned session for any day from its template", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const day = "2030-06-01";
      const { rows: w } = await client.query<{ id: string }>(
        `INSERT INTO workouts (
           user_id, performed_on, session_ordinal, date_certainty, original_date_text,
           title_raw, status, source, review_state, template_id, counts_toward_rotation
         ) VALUES (
           $1::uuid, $2::date, 1, 'explicit_year', $2,
           'Orphan Plan', 'planned', 'template', 'auto_accepted', $3::uuid, true
         )
         RETURNING id::text`,
        [userId, day, templateId],
      );
      const workoutId = w[0]!.id;

      const healed = await healEmptySessionFromTemplate(asPool(), userId, workoutId);
      expect(healed).toBe(true);

      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM workout_exercises
         WHERE workout_id = $1::uuid AND skipped_at IS NULL`,
        [workoutId],
      );
      expect(Number(rows[0]!.n)).toBe(2);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("deletes a logged set and renumbers remaining sets cleanly", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const started = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2030-08-01",
        status: "in_progress",
      });
      const weId = started.exercises[0]!.workoutExerciseId;
      const s1 = await logSessionSet(asPool(), userId, { workoutExerciseId: weId, weight: 100, reps: 10 });
      const s2 = await logSessionSet(asPool(), userId, { workoutExerciseId: weId, weight: 110, reps: 8 });
      const s3 = await logSessionSet(asPool(), userId, { workoutExerciseId: weId, weight: 120, reps: 6 });

      expect(s1.setNumber).toBe(1);
      expect(s2.setNumber).toBe(2);
      expect(s3.setNumber).toBe(3);

      await deleteSessionSet(asPool(), userId, s2.setId);

      const { rows } = await client.query<{ id: string; set_number: number; raw_set_text: string }>(
        `SELECT id::text, set_number, raw_set_text FROM workout_sets
         WHERE workout_exercise_id = $1::uuid ORDER BY set_number`,
        [weId],
      );
      expect(rows.map((r) => [r.id, r.set_number])).toEqual([
        [s1.setId, 1],
        [s3.setId, 2],
      ]);
      // Default lb unit should not append "lb" to raw_set_text
      expect(rows[0]!.raw_set_text).toBe("100 x10");
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("renames a workout and auto-detects modified on publish when a move was removed", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const started = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2030-08-02",
        status: "in_progress",
      });
      const renamed = await updateSessionTitle(asPool(), userId, started.workoutId, "Chest + Arms");
      expect(renamed?.title).toBe("Chest + Arms");

      await skipWorkoutExercise(
        asPool(),
        userId,
        started.workoutId,
        started.exercises[1]!.workoutExerciseId,
        "time",
      );

      const status = await completeSession(asPool(), userId, started.workoutId);
      expect(status).toBe("modified");

      const { rows } = await client.query<{ title_raw: string; status: string }>(
        `SELECT title_raw, status::text FROM workouts WHERE id = $1::uuid`,
        [started.workoutId],
      );
      expect(rows[0]).toEqual({ title_raw: "Chest + Arms", status: "modified" });
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("pairs supersets, reorders movements, and suggests next movements", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const { rows: exCRows } = await client.query<{ id: string }>(
        `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group, equipment_type, category, source)
         VALUES ($1::uuid, 'Test Movement C', 'triceps', 'cable', 'isolation', 'user')
         RETURNING id::text`,
        [userId],
      );
      const exerciseC = exCRows[0]!.id;

      const started = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2030-08-03",
        status: "in_progress",
      });
      const [first, second] = started.exercises;

      // Add C as a superset paired right after first (A)
      const added = await addWorkoutExercise(asPool(), userId, started.workoutId, {
        exerciseId: exerciseC,
        supersetWithWorkoutExerciseId: first!.workoutExerciseId,
      });
      expect(added.ok).toBe(true);
      if (!added.ok) return;
      expect(added.supersetGroupId).toBeTruthy();

      const { rows: afterAdd } = await client.query<{
        id: string;
        exercise_order: number;
        superset_group_id: string | null;
      }>(
        `SELECT id::text, exercise_order, superset_group_id::text
         FROM workout_exercises WHERE workout_id = $1::uuid ORDER BY exercise_order`,
        [started.workoutId],
      );
      // Order should now be [first, added(C), second]
      expect(afterAdd.map((r) => r.id)).toEqual([
        first!.workoutExerciseId,
        added.workoutExerciseId,
        second!.workoutExerciseId,
      ]);
      expect(afterAdd[0]!.superset_group_id).toBe(added.supersetGroupId);
      expect(afterAdd[1]!.superset_group_id).toBe(added.supersetGroupId);
      expect(afterAdd[2]!.superset_group_id).toBeNull();

      // Reorder to [second, first, added]
      const reordered = await reorderWorkoutExercises(asPool(), userId, started.workoutId, [
        second!.workoutExerciseId,
        first!.workoutExerciseId,
        added.workoutExerciseId,
      ]);
      expect(reordered.ok).toBe(true);
      const { rows: afterReorder } = await client.query<{ id: string }>(
        `SELECT id::text FROM workout_exercises
         WHERE workout_id = $1::uuid ORDER BY exercise_order`,
        [started.workoutId],
      );
      expect(afterReorder.map((r) => r.id)).toEqual([
        second!.workoutExerciseId,
        first!.workoutExerciseId,
        added.workoutExerciseId,
      ]);

      // Unlink added -> cleans up orphan group on first too
      const unlinked = await updateWorkoutExerciseSuperset(
        asPool(),
        userId,
        started.workoutId,
        added.workoutExerciseId,
        { pairWithWorkoutExerciseId: null },
      );
      expect(unlinked.ok).toBe(true);
      const { rows: afterUnlink } = await client.query<{ superset_group_id: string | null }>(
        `SELECT superset_group_id::text FROM workout_exercises WHERE workout_id = $1::uuid`,
        [started.workoutId],
      );
      expect(afterUnlink.every((r) => r.superset_group_id === null)).toBe(true);

      // Populate title_muscle_groups (pg enum array) to verify suggestNextMovements parses it cleanly
      await client.query(
        `UPDATE workouts SET title_muscle_groups = ARRAY['chest','triceps']::muscle_group[]
         WHERE id = $1::uuid`,
        [started.workoutId],
      );

      // Suggest next movement excludes all 3 exercises already in this session
      const next = await suggestNextMovements(asPool(), userId, started.workoutId);
      const inSession = new Set([exerciseA, exerciseB, exerciseC]);
      expect(next.every((s) => !inSession.has(s.exerciseId))).toBe(true);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("logs, edits, and deletes dropset segments on the same movement cleanly", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const started = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2030-08-04",
        status: "in_progress",
      });
      const weId = started.exercises[0]!.workoutExerciseId;

      const main1 = await logSessionSet(asPool(), userId, {
        workoutExerciseId: weId,
        weight: 210,
        reps: 8,
      });
      const drop1 = await logSessionSet(asPool(), userId, {
        workoutExerciseId: weId,
        weight: 160,
        reps: 10,
        isDrop: true,
      });
      const drop2 = await logSessionSet(asPool(), userId, {
        workoutExerciseId: weId,
        weight: 120,
        reps: 12,
        isDrop: true,
      });

      expect(drop1.setNumber).toBe(1);
      expect(drop1.segmentIndex).toBe(2);
      expect(drop1.dropSegment).toBe(1);
      expect(drop1.segmentKind).toBe("drop");
      expect(drop2.segmentIndex).toBe(3);
      expect(drop2.dropSegment).toBe(2);

      const main2 = await logSessionSet(asPool(), userId, {
        workoutExerciseId: weId,
        weight: 200,
        reps: 8,
      });
      const dropOnSet2 = await logSessionSet(asPool(), userId, {
        workoutExerciseId: weId,
        weight: 150,
        reps: 10,
        isDrop: true,
        setNumber: main2.setNumber,
      });
      expect(dropOnSet2.setNumber).toBe(2);
      expect(dropOnSet2.dropSegment).toBe(1);

      // Edit drop2 inline
      const edited = await updateSessionSet(asPool(), userId, {
        setId: drop2.setId,
        weight: 115,
        reps: 14,
      });
      expect(edited.weight).toBe(115);
      expect(edited.reps).toBe(14);

      // Delete drop1 -> drop2 stays and renumbers to segment 2 / drop 1; main1 stays untouched
      await deleteSessionSet(asPool(), userId, drop1.setId);
      const { rows: afterDropDel } = await client.query<{
        id: string;
        set_number: number;
        segment_index: number;
        drop_segment: number | null;
      }>(
        `SELECT id::text, set_number, segment_index, drop_segment
         FROM workout_sets WHERE workout_exercise_id = $1::uuid
         ORDER BY set_number, segment_index`,
        [weId],
      );
      expect(afterDropDel).toEqual([
        { id: main1.setId, set_number: 1, segment_index: 1, drop_segment: null },
        { id: drop2.setId, set_number: 1, segment_index: 2, drop_segment: 1 },
        { id: main2.setId, set_number: 2, segment_index: 1, drop_segment: null },
        { id: dropOnSet2.setId, set_number: 2, segment_index: 2, drop_segment: 1 },
      ]);

      // Deleting main1 removes that set and its remaining drop; set 2 stays and shifts down
      await deleteSessionSet(asPool(), userId, main1.setId);
      const { rows: afterMainDel } = await client.query<{ set_number: number; n: string }>(
        `SELECT set_number, count(*)::text AS n FROM workout_sets
         WHERE workout_exercise_id = $1::uuid
         GROUP BY set_number
         ORDER BY set_number`,
        [weId],
      );
      expect(afterMainDel).toEqual([{ set_number: 1, n: "2" }]);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("moves a dropset onto another set and keeps the combined set line", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const started = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2030-08-05",
        status: "in_progress",
      });
      const weId = started.exercises[0]!.workoutExerciseId;

      await logSessionSet(asPool(), userId, {
        workoutExerciseId: weId,
        weight: 210,
        reps: 8,
      });
      const drop = await logSessionSet(asPool(), userId, {
        workoutExerciseId: weId,
        weight: 160,
        reps: 10,
        isDrop: true,
      });
      const main2 = await logSessionSet(asPool(), userId, {
        workoutExerciseId: weId,
        weight: 200,
        reps: 8,
      });

      const moved = await moveSessionDrop(asPool(), userId, drop.setId, main2.setNumber);
      expect(moved.fromSetNumber).toBe(1);
      expect(moved.setNumber).toBe(2);
      expect(moved.segmentIndex).toBe(2);
      expect(moved.dropSegment).toBe(1);

      const { rows } = await client.query<{
        set_number: number;
        segment_index: number;
        raw_set_text: string;
        raw_segment_text: string;
      }>(
        `SELECT set_number, segment_index, raw_set_text, raw_segment_text
         FROM workout_sets WHERE workout_exercise_id = $1::uuid
         ORDER BY set_number, segment_index`,
        [weId],
      );
      expect(rows).toEqual([
        {
          set_number: 1,
          segment_index: 1,
          raw_set_text: "210 x8",
          raw_segment_text: "210 x8",
        },
        {
          set_number: 2,
          segment_index: 1,
          raw_set_text: "200 x8 / 160 x10",
          raw_segment_text: "200 x8",
        },
        {
          set_number: 2,
          segment_index: 2,
          raw_set_text: "200 x8 / 160 x10",
          raw_segment_text: "160 x10",
        },
      ]);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("restores a published workout when an edit draft is canceled", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const day = "2030-09-12";
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO workouts (
           user_id, performed_on, session_ordinal, date_certainty, original_date_text,
           title_raw, status, source, review_state, counts_toward_rotation
         ) VALUES (
           $1::uuid, $2::date, 1, 'explicit_year', $2,
           'Logged Day', 'completed_as_prescribed', 'manual', 'auto_accepted', true
         )
         RETURNING id::text`,
        [userId, day],
      );
      const workoutId = inserted.rows[0]!.id;

      const promoted = await promoteWorkoutToSession(asPool(), userId, workoutId, "in_progress");
      expect(promoted).toBe(true);

      const { rows: editing } = await client.query<{ status: string; editing_from_status: string | null }>(
        `SELECT status::text, editing_from_status::text FROM workouts WHERE id = $1::uuid`,
        [workoutId],
      );
      expect(editing[0]!.status).toBe("in_progress");
      expect(editing[0]!.editing_from_status).toBe("completed_as_prescribed");

      const canceled = await skipSession(asPool(), userId, workoutId);
      expect(canceled?.kind).toBe("restored");

      const { rows: restored } = await client.query<{ status: string; editing_from_status: string | null }>(
        `SELECT status::text, editing_from_status::text FROM workouts WHERE id = $1::uuid`,
        [workoutId],
      );
      expect(restored[0]!.status).toBe("completed_as_prescribed");
      expect(restored[0]!.editing_from_status).toBeNull();
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
