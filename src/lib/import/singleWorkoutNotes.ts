import type pg from "pg";
import { assignWorkoutGyms } from "../catalog/gyms";
import { applyVariantsFromImports } from "../catalog/variants";
import { withClient, withTransaction } from "../db/client";
import { parseNotesFile, type ParsedExerciseBlock, type ParsedSession } from "../importers/notes";
import { sha256 } from "../validation/census";
import { sessionBodyFingerprint } from "../validation/reconcile";
import { isIsoDate, workoutPath } from "../workouts/paths";
import { commitNotesFile, rollbackImportBatch } from "./commitNotes";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const PUBLISHED = [
  "historical_unclassified",
  "completed_as_prescribed",
  "modified",
  "supplemental",
] as const;

export interface SingleWorkoutPreview {
  preparedText: string;
  performedOn: string;
  title: string | null;
  weekday: string | null;
  location: string | null;
  exercises: { name: string; lines: string[] }[];
  existing: { id: string; title: string | null; status: string; sessionOrdinal: number }[];
  alreadySaved: boolean;
  savedOn: string | null;
}

export interface SingleWorkoutCommitResult {
  path: string;
  performedOn: string;
  title: string | null;
  replaced: number;
}

export function notesDateLine(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));
  return `${MONTH_NAMES[month - 1]} ${day} ${year}`;
}

/** Turn a pasted notes block into one dated session the importer can save. */
export function prepareSingleWorkoutNotes(
  raw: string,
  fallbackDate: string,
): { text: string; session: ParsedSession } {
  if (!isIsoDate(fallbackDate)) throw new Error("Choose a date for this workout");
  let text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) throw new Error("Paste one workout from your notes");

  let parsed = parseNotesFile("single-workout.txt", text);
  if (parsed.sessions.length === 0) {
    text = `${notesDateLine(fallbackDate)}\n${text}`;
    parsed = parseNotesFile("single-workout.txt", text);
  }
  if (parsed.sessions.length > 1) {
    throw new Error("Paste one workout at a time");
  }

  let session = parsed.sessions[0];
  if (!session) throw new Error("Could not read that workout");

  if (!session.isoDate) {
    const year = Number(fallbackDate.slice(0, 4));
    const monthName = MONTH_NAMES[(session.month || Number(fallbackDate.slice(5, 7))) - 1];
    text = `${monthName} ${year}\n${text}`;
    parsed = parseNotesFile("single-workout.txt", text);
    session = parsed.sessions[0];
  }

  if (!session?.isoDate) {
    throw new Error("Add a date to the notes, or pick the day above");
  }
  if (session.exercises.length === 0) {
    throw new Error("That paste has a date but no exercises");
  }
  return { text, session };
}

function exerciseLines(ex: ParsedExerciseBlock): string[] {
  const lines = [
    ...ex.sets.map((s) => s.raw),
    ...ex.cardio.flatMap((c) => c.rawLines),
    ...ex.lineNotes.map((n) => n.text),
    ...ex.unparsedLines.map((u) => u.raw),
  ];
  return lines.filter(Boolean);
}

export async function previewSingleWorkoutNotes(
  userId: string,
  raw: string,
  fallbackDate: string,
): Promise<SingleWorkoutPreview> {
  const prepared = prepareSingleWorkoutNotes(raw, fallbackDate);
  const fingerprint = sessionBodyFingerprint(
    prepared.session.rawText,
    prepared.session.dateLine,
    prepared.session.titleRaw,
  );

  return withClient(async (client) => {
    const existing = await client.query<{
      id: string;
      title_raw: string | null;
      status: string;
      session_ordinal: number;
    }>(
      `SELECT id::text, title_raw, status::text, session_ordinal
       FROM workouts
       WHERE user_id = $1::uuid
         AND performed_on = $2::date
         AND status = ANY($3::workout_status[])
       ORDER BY session_ordinal`,
      [userId, prepared.session.isoDate, PUBLISHED],
    );
    const saved = await client.query<{ performed_on: string }>(
      `SELECT performed_on::text
       FROM workouts
       WHERE user_id = $1::uuid
         AND content_fingerprint = $2
         AND status <> 'skipped'
       LIMIT 1`,
      [userId, fingerprint],
    );
    return {
      preparedText: prepared.text,
      performedOn: prepared.session.isoDate!,
      title: prepared.session.titleRaw,
      weekday: prepared.session.weekdayRaw,
      location: prepared.session.locationHints[0] ?? null,
      exercises: prepared.session.exercises.map((ex) => ({
        name: ex.rawName,
        lines: exerciseLines(ex),
      })),
      existing: existing.rows.map((row) => ({
        id: row.id,
        title: row.title_raw,
        status: row.status,
        sessionOrdinal: row.session_ordinal,
      })),
      alreadySaved: Boolean(saved.rows[0]),
      savedOn: saved.rows[0]?.performed_on ?? null,
    };
  });
}

async function deleteWorkoutsOnDate(
  client: pg.PoolClient,
  userId: string,
  performedOn: string,
  statuses: readonly string[],
): Promise<number> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE user_id = $1::uuid
       AND performed_on = $2::date
       AND status = ANY($3::workout_status[])`,
    [userId, performedOn, statuses],
  );
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return 0;

  await client.query(
    `DELETE FROM progress_milestones
     WHERE source_set_id IN (
       SELECT ws.id
       FROM workout_sets ws
       JOIN workout_exercises we ON we.id = ws.workout_exercise_id
       WHERE we.workout_id = ANY($1::uuid[])
     )`,
    [ids],
  );
  await client.query(
    `UPDATE raw_import_lines
     SET committed_set_id = NULL,
         committed_cardio_id = NULL,
         committed_workout_exercise_id = NULL,
         updated_at = now()
     WHERE committed_workout_exercise_id IN (
       SELECT id FROM workout_exercises WHERE workout_id = ANY($1::uuid[])
     )
        OR committed_set_id IN (
       SELECT ws.id
       FROM workout_sets ws
       JOIN workout_exercises we ON we.id = ws.workout_exercise_id
       WHERE we.workout_id = ANY($1::uuid[])
     )
        OR committed_cardio_id IN (
       SELECT id FROM cardio_entries WHERE workout_id = ANY($1::uuid[])
     )`,
    [ids],
  );
  await client.query(
    `UPDATE raw_import_records SET workout_id = NULL, updated_at = now()
     WHERE workout_id = ANY($1::uuid[])`,
    [ids],
  );
  const del = await client.query(`DELETE FROM workouts WHERE id = ANY($1::uuid[])`, [ids]);
  return del.rowCount ?? 0;
}

export async function commitSingleWorkoutNotes(
  userId: string,
  raw: string,
  fallbackDate: string,
  opts: { replaceExisting?: boolean } = {},
): Promise<SingleWorkoutCommitResult> {
  const preview = await previewSingleWorkoutNotes(userId, raw, fallbackDate);
  if (preview.alreadySaved) {
    throw new Error(
      preview.savedOn && preview.savedOn !== preview.performedOn
        ? `This notes workout is already saved on ${preview.savedOn}`
        : "This notes workout is already saved",
    );
  }
  if (preview.existing.length > 0 && !opts.replaceExisting) {
    throw new Error("That day already has a workout. Replace it, or keep both.");
  }

  await clearDiscardedCopies(userId, preview.preparedText);

  const replaced = await withTransaction(async (client) => {
    let removed = 0;
    if (opts.replaceExisting) {
      removed += await deleteWorkoutsOnDate(client, userId, preview.performedOn, PUBLISHED);
    }
    // Discarded rows stay in the database and still occupy the day's first slot.
    // Clear them when this import is becoming the day's saved workout.
    if (opts.replaceExisting || preview.existing.length === 0) {
      removed += await deleteWorkoutsOnDate(client, userId, preview.performedOn, ["skipped"]);
    }
    return removed;
  });

  const fileName = `single-${preview.performedOn}.txt`;
  const result = await commitNotesFile({
    userId,
    fileName,
    buffer: Buffer.from(preview.preparedText, "utf8"),
  });
  if (result.workoutsCreated < 1 || !result.batchId) {
    throw new Error("Could not save that workout from the notes");
  }

  await withTransaction(async (client) => {
    await assignWorkoutGyms(client, userId);
    await applyVariantsFromImports(client, userId);
  });

  const saved = await withClient(async (client) => {
    const { rows } = await client.query<{
      performed_on: string;
      session_ordinal: number;
      title_raw: string | null;
    }>(
      `SELECT performed_on::text, session_ordinal, title_raw
       FROM workouts
       WHERE import_batch_id = $1::uuid
       ORDER BY session_ordinal
       LIMIT 1`,
      [result.batchId],
    );
    return rows[0] ?? null;
  });
  if (!saved) throw new Error("Saved the notes, but the workout could not be opened");

  return {
    path: workoutPath(saved.performed_on, saved.session_ordinal),
    performedOn: saved.performed_on,
    title: saved.title_raw,
    replaced,
  };
}

/** A discarded import keeps its file hash and skipped row. Clear those so the same notes can be saved again. */
async function clearDiscardedCopies(userId: string, preparedText: string): Promise<void> {
  const fileSha = sha256(Buffer.from(preparedText, "utf8"));
  const batchIds = await withClient(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `SELECT b.id::text
       FROM import_batches b
       WHERE b.user_id = $1::uuid
         AND b.file_sha256 = $2
         AND b.status <> 'rolled_back'
         AND NOT EXISTS (
           SELECT 1 FROM workouts w
           WHERE w.import_batch_id = b.id
             AND w.status <> 'skipped'
         )`,
      [userId, fileSha],
    );
    return rows.map((row) => row.id);
  });
  for (const batchId of batchIds) {
    await rollbackImportBatch(batchId);
  }
}
