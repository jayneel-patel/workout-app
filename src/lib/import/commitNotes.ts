/**
 * Multi-user-ready notes import commit.
 *
 * Any onboarded `user_id` can import their own file(s). Raw lines are always stored;
 * observed workouts are created only for sessions that have a resolvable date and are
 * not excluded as superseded duplicates. Rollback clears observed rows and marks the
 * batch rolled_back so the same file hash can be re-imported later.
 */
import type pg from "pg";
import {
  conflictExclusions,
  parseNotesFile,
  PARSER_VERSION,
  type ParsedFile,
  type ParsedSession,
  type ParsedSet,
} from "../importers/notes";
import { weekdayIndex } from "../importers/notes/dates";
import { sha256, splitPhysicalLines } from "../validation/census";
import { sessionBodyFingerprint } from "../validation/reconcile";
import { withTransaction } from "../db/client";
import { classifyPhysicalLines, type ClassifiedLine } from "./classifyLines";
import { resolveOrCreateExercise } from "./exercises";
import { normalizeAlias, shouldExcludeFromStrength, weightBasisForKind } from "./normalize";
import { resolveWeightUnit } from "./weightUnits";
import { muscleGroupFromExerciseName, muscleGroupsFromTitle } from "../catalog/muscleGroups";

export interface CommitNotesInput {
  userId: string;
  fileName: string;
  /** Original file bytes (UTF-8). Prefer Buffer so SHA-256 matches the uploaded file. */
  buffer: Buffer;
  sourceType?: "notes_text";
  /** When true, skip DB writes and return a plan summary. */
  dryRun?: boolean;
}

export interface CommitNotesResult {
  batchId: string | null;
  fileName: string;
  fileSha256: string;
  dryRun: boolean;
  sessionsTotal: number;
  sessionsCommitted: number;
  sessionsHeld: number;
  sessionsExcluded: number;
  workoutsCreated: number;
  setsCreated: number;
  cardioCreated: number;
  exercisesCreated: number;
  heldReasons: { startLine: number; reason: string }[];
  excludedReasons: { startLine: number; reason: string }[];
}

export interface RollbackResult {
  batchId: string;
  workoutsDeleted: number;
  status: "rolled_back";
}

type LineDisposition =
  | "not_applicable"
  | "committed"
  | "held_for_review"
  | "excluded_by_user"
  | "superseded_duplicate";

interface SessionPlan {
  session: ParsedSession;
  recordIndex: number;
  action: "commit" | "hold" | "exclude";
  reason: string | null;
  fingerprint: string | null;
  dateCertainty: "explicit_year" | "inferred_year" | "user_corrected" | null;
}

export async function commitNotesFile(
  input: CommitNotesInput,
  client?: pg.PoolClient,
): Promise<CommitNotesResult> {
  if (client) return commitWithClient(client, input);
  return withTransaction((c) => commitWithClient(c, input));
}

async function commitWithClient(client: pg.PoolClient, input: CommitNotesInput): Promise<CommitNotesResult> {
  const sourceType = input.sourceType ?? "notes_text";
  const text = input.buffer.toString("utf8");
  const fileSha = sha256(input.buffer);
  const { lines: physical, hasBom } = splitPhysicalLines(text);
  const newlineStyle = detectNewlineStyle(physical);

  // parseNotesFile already applies standing import decisions.
  const parsed = parseNotesFile(input.fileName, text);

  const exclusions = conflictExclusions([parsed]);
  const classified = classifyPhysicalLines(parsed, physical);
  const plans = planSessions(parsed, exclusions);

  const empty: CommitNotesResult = {
    batchId: null,
    fileName: input.fileName,
    fileSha256: fileSha,
    dryRun: !!input.dryRun,
    sessionsTotal: parsed.sessions.length,
    sessionsCommitted: plans.filter((p) => p.action === "commit").length,
    sessionsHeld: plans.filter((p) => p.action === "hold").length,
    sessionsExcluded: plans.filter((p) => p.action === "exclude").length,
    workoutsCreated: 0,
    setsCreated: 0,
    cardioCreated: 0,
    exercisesCreated: 0,
    heldReasons: plans.filter((p) => p.action === "hold").map((p) => ({ startLine: p.session.startLine, reason: p.reason! })),
    excludedReasons: plans
      .filter((p) => p.action === "exclude")
      .map((p) => ({ startLine: p.session.startLine, reason: p.reason! })),
  };

  if (input.dryRun) return empty;

  // Block active re-upload of the same bytes for this user.
  const existing = await client.query<{ id: string; status: string }>(
    `SELECT id::text, status::text FROM import_batches
     WHERE user_id = $1::uuid AND file_sha256 = $2 AND status <> 'rolled_back'
     LIMIT 1`,
    [input.userId, fileSha],
  );
  if (existing.rows[0]) {
    throw new Error(
      `File already imported for this user (batch ${existing.rows[0].id}, status=${existing.rows[0].status}). ` +
        `Rollback that batch first, or import a different file.`,
    );
  }

  const userCheck = await client.query(`SELECT 1 FROM users WHERE id = $1::uuid`, [input.userId]);
  if (userCheck.rowCount === 0) {
    throw new Error(`Unknown user_id ${input.userId}. Create the user profile before importing.`);
  }

  const headerText = parsed.headerLines.join("\n") || null;
  const batchIns = await client.query<{ id: string }>(
    `INSERT INTO import_batches (
       user_id, source_type, file_name, file_sha256, file_size_bytes, line_count,
       has_bom, newline_style, header_text, parser_name, parser_version, status,
       validation_status, parse_summary
     ) VALUES (
       $1::uuid, $2, $3, $4, $5, $6,
       $7, $8, $9, 'notes', $10, 'parsed',
       'not_run', $11::jsonb
     )
     RETURNING id::text`,
    [
      input.userId,
      sourceType,
      input.fileName,
      fileSha,
      input.buffer.length,
      physical.length,
      hasBom,
      newlineStyle,
      headerText,
      PARSER_VERSION,
      JSON.stringify({
        sessions: parsed.sessions.length,
        lineAccounting: parsed.lineAccounting,
        held: empty.sessionsHeld,
        excluded: empty.sessionsExcluded,
      }),
    ],
  );
  const batchId = batchIns.rows[0]!.id;

  // --- raw_import_records ---
  const recordIds = new Map<number, string>(); // recordIndex → id

  // File header record (index 0). If the first session starts on line 1, keep a
  // placeholder range 1..1 with empty text so record_index 0 always exists.
  const headerEnd = parsed.sessions[0] ? parsed.sessions[0].startLine - 1 : physical.length;
  const headerStart = 1;
  const hasHeaderLines = headerEnd >= headerStart;
  const headerRaw = hasHeaderLines
    ? physical
        .slice(headerStart - 1, headerEnd)
        .map((l) => l.text)
        .join("\n")
    : "";
  const headerRec = await client.query<{ id: string }>(
    `INSERT INTO raw_import_records (
       import_batch_id, record_kind, record_index, start_line, end_line,
       raw_text, raw_text_sha256, content_fingerprint, parse_status, parse_issues,
       parsed_snapshot, review_state
     ) VALUES (
       $1::uuid, 'file_header', 0, $2, $3,
       $4, $5, NULL, 'clean', '[]'::jsonb,
       $6::jsonb, 'auto_accepted'
     )
     RETURNING id::text`,
    [
      batchId,
      1,
      hasHeaderLines ? headerEnd : 1,
      headerRaw,
      sha256(headerRaw),
      JSON.stringify({ headerLines: parsed.headerLines }),
    ],
  );
  recordIds.set(0, headerRec.rows[0]!.id);

  for (const plan of plans) {
    const s = plan.session;
    const parseStatus = worstParseStatus(s);
    const rec = await client.query<{ id: string }>(
      `INSERT INTO raw_import_records (
         import_batch_id, record_kind, record_index, start_line, end_line,
         raw_text, raw_text_sha256, content_fingerprint, parse_status, parse_issues,
         parsed_snapshot, review_state
       ) VALUES (
         $1::uuid, 'session', $2, $3, $4,
         $5, $6, $7, $8, $9::jsonb,
         $10::jsonb, $11
       )
       RETURNING id::text`,
      [
        batchId,
        plan.recordIndex,
        s.startLine,
        s.endLine,
        s.rawText,
        sha256(s.rawText),
        plan.fingerprint,
        parseStatus,
        JSON.stringify(s.issues),
        JSON.stringify(sessionSnapshot(s)),
        plan.action === "hold" ? "pending" : "auto_accepted",
      ],
    );
    recordIds.set(plan.recordIndex, rec.rows[0]!.id);
  }

  // --- raw_import_lines (bulk) ---
  const lineIds = await insertRawLines(client, batchId, classified, recordIds, plans);

  // --- observed layer ---
  const exerciseCache = new Map<string, Awaited<ReturnType<typeof resolveOrCreateExercise>>>();
  let workoutsCreated = 0;
  let setsCreated = 0;
  let cardioCreated = 0;
  let exercisesCreated = 0;

  // Preload max session_ordinal per date already in DB for this user.
  const ordinalFloor = await loadOrdinalFloors(client, input.userId);
  const ordinalCursor = new Map<string, number>(ordinalFloor);

  // Fingerprints already committed for this user (cross-file exact dupes).
  const existingFingerprints = await loadFingerprints(client, input.userId);

  for (const plan of plans) {
    const recordId = recordIds.get(plan.recordIndex)!;
    if (plan.action === "exclude") {
      await client.query(
        `INSERT INTO import_review_decisions (
           user_id, import_batch_id, decision_type, target_raw_import_record_id,
           before_value, after_value, scope, reason
         ) VALUES (
           $1::uuid, $2::uuid, 'choose_duplicate', $3::uuid,
           $4::jsonb, $5::jsonb, 'this_session', $6
         )`,
        [
          input.userId,
          batchId,
          recordId,
          JSON.stringify({ action: "candidate" }),
          JSON.stringify({ action: "excluded" }),
          plan.reason,
        ],
      );
      continue;
    }

    if (plan.action === "hold") continue;

    // Exact fingerprint already present for this user → treat as superseded, no new workout.
    if (plan.fingerprint && existingFingerprints.has(plan.fingerprint)) {
      await markRecordLines(client, recordId, "superseded_duplicate");
      await client.query(
        `INSERT INTO import_review_decisions (
           user_id, import_batch_id, decision_type, target_raw_import_record_id,
           before_value, after_value, scope, reason
         ) VALUES (
           $1::uuid, $2::uuid, 'choose_duplicate', $3::uuid,
           $4::jsonb, $5::jsonb, 'this_session', $6
         )`,
        [
          input.userId,
          batchId,
          recordId,
          JSON.stringify({ fingerprint: plan.fingerprint }),
          JSON.stringify({ action: "superseded_duplicate" }),
          "Exact content fingerprint already committed for this user; raw retained, no new workout.",
        ],
      );
      empty.sessionsExcluded++;
      empty.sessionsCommitted--;
      empty.excludedReasons.push({
        startLine: plan.session.startLine,
        reason: "Exact fingerprint already committed for this user.",
      });
      continue;
    }

    const s = plan.session;
    const date = s.isoDate!;
    const nextOrdinal = (ordinalCursor.get(date) ?? 0) + 1;
    ordinalCursor.set(date, nextOrdinal);

    const weekdayNoted = s.weekdayRaw ? weekdayIndex(s.weekdayRaw) : null;

    const titleMuscles = muscleGroupsFromTitle(s.titleRaw);
    const workoutIns = await client.query<{ id: string }>(
      `INSERT INTO workouts (
         user_id, performed_on, session_ordinal, date_certainty, original_date_text,
         weekday_noted, title_raw, title_muscle_groups, location_raw, status, source,
         import_batch_id, raw_import_record_id, content_fingerprint, review_state
       ) VALUES (
         $1::uuid, $2::date, $3, $4, $5,
         $6, $7, $8::muscle_group[], $9, 'historical_unclassified', 'import',
         $10::uuid, $11::uuid, $12, 'auto_accepted'
       )
       RETURNING id::text`,
      [
        input.userId,
        date,
        nextOrdinal,
        plan.dateCertainty,
        s.dateLine,
        weekdayNoted,
        s.titleRaw,
        titleMuscles.length ? titleMuscles : null,
        s.locationHints,
        batchId,
        recordId,
        plan.fingerprint,
      ],
    );
    const workoutId = workoutIns.rows[0]!.id;
    workoutsCreated++;
    if (plan.fingerprint) existingFingerprints.add(plan.fingerprint);

    // Drop any Train drafts for this day — import is the published record.
    await client.query(
      `UPDATE workouts
       SET status = 'skipped', counts_toward_rotation = false, updated_at = now()
       WHERE user_id = $1::uuid
         AND performed_on = $2::date
         AND id <> $3::uuid
         AND status IN ('planned', 'in_progress')`,
      [input.userId, date, workoutId],
    );

    await client.query(`UPDATE raw_import_records SET workout_id = $1::uuid, updated_at = now() WHERE id = $2::uuid`, [
      workoutId,
      recordId,
    ]);

    let cardioBout = 0;
    for (const ex of s.exercises) {
      const normKey = normalizeAlias(ex.rawName) || "unnamed exercise";
      const wasCached = exerciseCache.has(normKey);
      const resolved = await resolveOrCreateExercise(client, input.userId, ex.rawName, batchId, exerciseCache);
      if (!wasCached && resolved.created) exercisesCreated++;

      const nameLineId = ex.implicitName ? null : (lineIds.get(ex.sourceLine) ?? null);
      const weIns = await client.query<{ id: string }>(
        `INSERT INTO workout_exercises (
           workout_id, exercise_id, exercise_order, original_label, qualifiers,
           setup_notes, resolution, alias_id, implicit_name,
           source_line_start, source_line_end, raw_import_line_id
         ) VALUES (
           $1::uuid, $2::uuid, $3, $4, $5,
           $6::jsonb, $7, $8::uuid, $9,
           $10, $11, $12::uuid
         )
         RETURNING id::text`,
        [
          workoutId,
          resolved.exerciseId,
          ex.order,
          ex.rawName,
          ex.qualifiers,
          JSON.stringify(
            ex.lineNotes.map((n) => ({ after_set: n.afterSetCount, text: n.text, source_line: n.sourceLine })),
          ),
          resolved.resolution,
          resolved.aliasId,
          ex.implicitName,
          ex.sourceLine,
          exerciseEndLine(ex),
          nameLineId,
        ],
      );
      const weId = weIns.rows[0]!.id;
      if (nameLineId) {
        await client.query(
          `UPDATE raw_import_lines
           SET committed_workout_exercise_id = $1::uuid, disposition = 'committed', updated_at = now()
           WHERE id = $2::uuid`,
          [weId, nameLineId],
        );
      }

      let setNumber = 0;
      for (const set of ex.sets) {
        setNumber++;
        const rawLineId = lineIds.get(set.sourceLine);
        if (!rawLineId) {
          throw new Error(`Missing raw line id for set at ${input.fileName}:${set.sourceLine}`);
        }
        const n = await insertSetSegments(client, weId, setNumber, set, rawLineId);
        setsCreated += n;
        await client.query(
          `UPDATE raw_import_lines
           SET disposition = 'committed', updated_at = now()
           WHERE id = $1::uuid AND disposition <> 'committed'`,
          [rawLineId],
        );
      }

      for (const c of ex.cardio) {
        cardioBout += 1;
        const cardioLineIds = c.sourceLines.map((ln) => lineIds.get(ln)).filter((id): id is string => !!id);
        const cardioIns = await client.query<{ id: string }>(
          `INSERT INTO cardio_entries (
             workout_id, workout_exercise_id, activity, bout_index,
             incline_setting, speed_setting, speed_unit, duration_minutes, distance_miles,
             is_total_summary, details_logged, raw_text, source_lines, raw_import_line_ids
           ) VALUES (
             $1::uuid, $2::uuid, $3, $4,
             $5, $6, $7, $8, $9,
             $10, $11, $12, $13, $14::uuid[]
           )
           RETURNING id::text`,
          [
            workoutId,
            weId,
            ex.baseName || ex.rawName || "Cardio",
            cardioBout,
            c.inclinePercent,
            c.speedMph,
            c.speedMph != null ? "mph_assumed" : "unknown",
            c.durationMinutes,
            c.distanceMiles,
            c.isTotal,
            true,
            c.rawLines,
            c.sourceLines,
            cardioLineIds,
          ],
        );
        cardioCreated++;
        const cardioId = cardioIns.rows[0]!.id;
        for (const lid of cardioLineIds) {
          await client.query(
            `UPDATE raw_import_lines
             SET committed_cardio_id = $1::uuid, disposition = 'committed', updated_at = now()
             WHERE id = $2::uuid`,
            [cardioId, lid],
          );
        }
      }

      // Qualifier / unparsed lines inside the block: mark disposition.
      for (const n of ex.lineNotes) {
        const lid = lineIds.get(n.sourceLine);
        if (lid) {
          await client.query(
            `UPDATE raw_import_lines SET disposition = 'committed', updated_at = now() WHERE id = $1::uuid`,
            [lid],
          );
        }
      }
      for (const u of ex.unparsedLines) {
        const lid = lineIds.get(u.sourceLine);
        if (lid) {
          await client.query(
            `UPDATE raw_import_lines SET disposition = 'held_for_review', updated_at = now() WHERE id = $1::uuid`,
            [lid],
          );
        }
      }
    }

    // Non-exercise session lines (date/weekday/title/location) → committed when workout exists.
    await client.query(
      `UPDATE raw_import_lines
       SET disposition = 'committed', updated_at = now()
       WHERE raw_import_record_id = $1::uuid
         AND line_class IN ('date','weekday','title','location')
         AND disposition = 'not_applicable'`,
      [recordId],
    );
  }

  await client.query(
    `UPDATE import_batches
     SET status = 'committed', committed_at = now(), updated_at = now(),
         parse_summary = parse_summary || $2::jsonb
     WHERE id = $1::uuid`,
    [
      batchId,
      JSON.stringify({
        workoutsCreated,
        setsCreated,
        cardioCreated,
        exercisesCreated,
      }),
    ],
  );

  return {
    ...empty,
    batchId,
    workoutsCreated,
    setsCreated,
    cardioCreated,
    exercisesCreated,
    dryRun: false,
  };
}

export async function rollbackImportBatch(batchId: string, client?: pg.PoolClient): Promise<RollbackResult> {
  if (client) return rollbackWithClient(client, batchId);
  return withTransaction((c) => rollbackWithClient(c, batchId));
}

async function rollbackWithClient(client: pg.PoolClient, batchId: string): Promise<RollbackResult> {
  const batch = await client.query<{ status: string; user_id: string }>(
    `SELECT status::text, user_id::text FROM import_batches WHERE id = $1::uuid`,
    [batchId],
  );
  if (!batch.rows[0]) throw new Error(`Unknown import batch ${batchId}`);
  if (batch.rows[0].status === "rolled_back") {
    return { batchId, workoutsDeleted: 0, status: "rolled_back" };
  }

  // Clear line FKs that point at observed rows before deleting workouts.
  await client.query(
    `UPDATE raw_import_lines
     SET committed_set_id = NULL,
         committed_cardio_id = NULL,
         committed_workout_exercise_id = NULL,
         disposition = CASE
           WHEN line_class = 'blank' THEN 'not_applicable'::line_disposition
           WHEN line_class = 'file_header' THEN 'not_applicable'::line_disposition
           ELSE 'not_applicable'::line_disposition
         END,
         updated_at = now()
     WHERE import_batch_id = $1::uuid`,
    [batchId],
  );
  await client.query(
    `UPDATE raw_import_records SET workout_id = NULL, updated_at = now() WHERE import_batch_id = $1::uuid`,
    [batchId],
  );

  const del = await client.query(
    `DELETE FROM workouts WHERE import_batch_id = $1::uuid RETURNING id`,
    [batchId],
  );

  // Decisions for this batch cascade via FK; keep raw records/lines.
  await client.query(
    `UPDATE import_batches
     SET status = 'rolled_back', rolled_back_at = now(), updated_at = now()
     WHERE id = $1::uuid`,
    [batchId],
  );

  return { batchId, workoutsDeleted: del.rowCount ?? 0, status: "rolled_back" };
}

// --------------------------------------------------------------------------- helpers

function planSessions(
  parsed: ParsedFile,
  exclusions: Map<string, string>,
): SessionPlan[] {
  return parsed.sessions.map((session, i) => {
    const key = `${parsed.fileName}:${session.startLine}`;
    const excludeReason = exclusions.get(key);
    const fingerprint = sessionBodyFingerprint(session.rawText, session.dateLine, session.titleRaw);

    if (excludeReason) {
      return {
        session,
        recordIndex: i + 1,
        action: "exclude" as const,
        reason: excludeReason,
        fingerprint,
        dateCertainty: null,
      };
    }

    if (!session.isoDate) {
      return {
        session,
        recordIndex: i + 1,
        action: "hold" as const,
        reason: "Session date cannot be established; supply/approve a date before commit.",
        fingerprint,
        dateCertainty: null,
      };
    }

    const dateCertainty = session.issues.some((x) => x.code === "date_decision_applied")
      ? ("user_corrected" as const)
      : session.yearInferred || session.explicitYear == null
        ? ("inferred_year" as const)
        : ("explicit_year" as const);

    return {
      session,
      recordIndex: i + 1,
      action: "commit" as const,
      reason: null,
      fingerprint,
      dateCertainty,
    };
  });
}

function dispositionForLine(cl: ClassifiedLine, plans: SessionPlan[]): LineDisposition {
  if (cl.lineClass === "blank" || cl.lineClass === "file_header") return "not_applicable";
  if (cl.recordIndex === 0) return "not_applicable";
  const plan = plans.find((p) => p.recordIndex === cl.recordIndex);
  if (!plan) return "not_applicable";
  if (plan.action === "exclude") return "superseded_duplicate";
  if (plan.action === "hold") return "held_for_review";
  if (cl.lineClass === "unparsed") return "held_for_review";
  return "not_applicable"; // set to committed as rows are written
}

function worstParseStatus(s: ParsedSession): "clean" | "has_info" | "has_warnings" | "has_errors" {
  const all = [
    ...s.issues,
    ...s.exercises.flatMap((e) => [...e.issues, ...e.sets.flatMap((set) => set.issues)]),
  ];
  if (all.some((i) => i.severity === "error")) return "has_errors";
  if (all.some((i) => i.severity === "warning")) return "has_warnings";
  if (all.some((i) => i.severity === "info")) return "has_info";
  return "clean";
}

function sessionSnapshot(s: ParsedSession) {
  return {
    index: s.index,
    isoDate: s.isoDate,
    dateLine: s.dateLine,
    titleRaw: s.titleRaw,
    exerciseCount: s.exercises.length,
    setCount: s.exercises.reduce((n, e) => n + e.sets.length, 0),
    issues: s.issues,
  };
}

function exerciseEndLine(ex: {
  sourceLine: number;
  sets: { sourceLine: number }[];
  cardio: { sourceLines: number[] }[];
  lineNotes: { sourceLine: number }[];
  unparsedLines: { sourceLine: number }[];
}): number {
  const nums = [
    ex.sourceLine,
    ...ex.sets.map((s) => s.sourceLine),
    ...ex.cardio.flatMap((c) => c.sourceLines),
    ...ex.lineNotes.map((n) => n.sourceLine),
    ...ex.unparsedLines.map((u) => u.sourceLine),
  ];
  return Math.max(...nums);
}

function detectNewlineStyle(lines: { ending: string }[]): "lf" | "crlf" | "mixed" | "none" {
  const endings = new Set(lines.map((l) => l.ending).filter((e) => e !== "none"));
  if (endings.size === 0) return "none";
  if (endings.size > 1) return "mixed";
  const only = [...endings][0]!;
  if (only === "crlf") return "crlf";
  return "lf";
}

async function loadOrdinalFloors(client: pg.PoolClient, userId: string): Promise<Map<string, number>> {
  const { rows } = await client.query<{ performed_on: string; max_ord: number }>(
    `SELECT performed_on::text, max(session_ordinal)::int AS max_ord
     FROM workouts WHERE user_id = $1::uuid
     GROUP BY performed_on`,
    [userId],
  );
  return new Map(rows.map((r) => [r.performed_on, r.max_ord]));
}

async function loadFingerprints(client: pg.PoolClient, userId: string): Promise<Set<string>> {
  const { rows } = await client.query<{ content_fingerprint: string }>(
    `SELECT content_fingerprint FROM workouts
     WHERE user_id = $1::uuid
       AND content_fingerprint IS NOT NULL
       AND status <> 'skipped'`,
    [userId],
  );
  return new Set(rows.map((r) => r.content_fingerprint));
}

async function markRecordLines(client: pg.PoolClient, recordId: string, disposition: LineDisposition) {
  await client.query(
    `UPDATE raw_import_lines
     SET disposition = $2::line_disposition, updated_at = now()
     WHERE raw_import_record_id = $1::uuid AND line_class <> 'blank'`,
    [recordId, disposition],
  );
}

async function insertRawLines(
  client: pg.PoolClient,
  batchId: string,
  classified: ClassifiedLine[],
  recordIds: Map<number, string>,
  plans: SessionPlan[],
): Promise<Map<number, string>> {
  const lineNos: number[] = [];
  const texts: string[] = [];
  const endings: string[] = [];
  const classes: string[] = [];
  const recordIdList: string[] = [];
  const dispositions: string[] = [];

  for (const cl of classified) {
    const recordId = recordIds.get(cl.recordIndex);
    if (!recordId) continue;
    lineNos.push(cl.lineNo);
    texts.push(cl.rawText);
    endings.push(cl.lineEnding);
    classes.push(cl.lineClass);
    recordIdList.push(recordId);
    dispositions.push(dispositionForLine(cl, plans));
  }

  const { rows } = await client.query<{ id: string; line_no: number }>(
    `INSERT INTO raw_import_lines (
       import_batch_id, line_no, raw_text, line_ending, line_class,
       raw_import_record_id, disposition
     )
     SELECT
       $1::uuid,
       u.line_no,
       u.raw_text,
       u.line_ending::line_ending,
       u.line_class::line_class,
       u.record_id::uuid,
       u.disposition::line_disposition
     FROM unnest(
       $2::int[],
       $3::text[],
       $4::text[],
       $5::text[],
       $6::uuid[],
       $7::text[]
     ) AS u(line_no, raw_text, line_ending, line_class, record_id, disposition)
     RETURNING id::text, line_no`,
    [batchId, lineNos, texts, endings, classes, recordIdList, dispositions],
  );

  return new Map(rows.map((r) => [r.line_no, r.id]));
}

async function insertSetSegments(
  client: pg.PoolClient,
  workoutExerciseId: string,
  setNumber: number,
  set: ParsedSet,
  rawLineId: string,
): Promise<number> {
  let dropCounter = 0;
  let firstSetId: string | null = null;
  let count = 0;

  for (let i = 0; i < set.segments.length; i++) {
    const seg = set.segments[i]!;
    const segmentIndex = i + 1;
    let dropSegment: number | null = null;
    if (seg.kind === "drop") {
      dropCounter += 1;
      dropSegment = dropCounter;
    }

    const weightUnit = resolveWeightUnit({
      weightKind: seg.weightKind,
      weightLogged: seg.weight,
      preferredUnit: "lb",
    });
    const weightBasis = weightBasisForKind(seg.weightKind);
    const excluded = shouldExcludeFromStrength({
      tags: set.tags,
      segmentKind: seg.kind,
      weightUnit,
      weightKind: seg.weightKind,
    });
    const reviewState = set.issues.some((x) => x.severity === "warning" || x.severity === "error")
      ? "reviewed"
      : "auto_accepted";

    const row = await client.query<{ id: string }>(
      `INSERT INTO workout_sets (
         workout_exercise_id, set_number, segment_index, drop_segment, segment_kind,
         set_type, weight_logged, weight_kind, weight_unit, weight_basis,
         reps, side, duration_seconds, grip, is_failure,
         tags, annotations, notes,
         raw_set_text, raw_segment_text, source_line, raw_import_line_id,
         expanded_from_shorthand, parse_issue_codes, review_state, excluded_from_strength
       ) VALUES (
         $1::uuid, $2, $3, $4, $5,
         $6, $7, $8, $9, $10,
         $11, $12, $13, $14, $15,
         $16, $17, $18,
         $19, $20, $21, $22::uuid,
         $23, $24, $25, $26
       )
       RETURNING id::text`,
      [
        workoutExerciseId,
        setNumber,
        segmentIndex,
        dropSegment,
        seg.kind,
        set.setType,
        seg.weight,
        seg.weightKind,
        weightUnit,
        weightBasis,
        seg.reps,
        seg.side,
        seg.durationSeconds,
        seg.grip,
        seg.isFailure,
        set.tags,
        set.annotations,
        set.notes,
        set.raw,
        seg.raw,
        set.sourceLine,
        rawLineId,
        !!set.expandedFrom,
        set.issues.map((x) => x.code),
        reviewState,
        excluded,
      ],
    );
    count++;
    if (!firstSetId) firstSetId = row.rows[0]!.id;
  }

  if (firstSetId) {
    await client.query(
      `UPDATE raw_import_lines
       SET committed_set_id = $1::uuid, updated_at = now()
       WHERE id = $2::uuid`,
      [firstSetId, rawLineId],
    );
  }
  return count;
}
