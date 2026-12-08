/**
 * V6 — Database read-back (docs/IMPORT_VALIDATION.md).
 * Proves committed Postgres rows still match the source notes.
 */
import fs from "node:fs";
import path from "node:path";
import type pg from "pg";
import { conflictExclusions, parseNotesFile, PARSER_VERSION } from "../importers/notes";
import { sha256 } from "./census";
import { sessionBodyFingerprint } from "./reconcile";
import { mkCheck, summarize, type Check, type ValidationReport } from "./types";

export interface DbReadbackOptions {
  userId: string;
  samplesDir: string;
  maxDiffDetails?: number;
}

export async function runDbReadback(client: pg.PoolClient, opts: DbReadbackOptions): Promise<ValidationReport> {
  const checks: Check[] = [];
  const maxDiff = opts.maxDiffDetails ?? 25;

  const { rows: batches } = await client.query<{
    id: string;
    file_name: string;
    file_sha256: string;
    line_count: number;
  }>(
    `SELECT id::text, file_name, file_sha256, line_count
     FROM import_batches
     WHERE user_id = $1::uuid AND status = 'committed'
     ORDER BY file_name`,
    [opts.userId],
  );

  checks.push(
    mkCheck("V6.batches_present", "batch", opts.userId, true, batches.length > 0, {
      message: `${batches.length} committed batch(es)`,
    }),
  );

  if (batches.length === 0) return finish(checks);

  checks.push(...(await checkNoOrphans(client, opts.userId)));
  checks.push(...(await checkLineLinks(client, opts.userId)));
  checks.push(...(await checkDates(client, opts.userId)));
  checks.push(...(await checkNulls(client, opts.userId)));

  let totalWorkouts = 0;
  let totalSetRows = 0;
  let expectedWorkouts = 0;
  let expectedSetRows = 0;
  const roundTripDiffs: { file: string; workoutId: string; date: string; reason: string }[] = [];

  for (const batch of batches) {
    const samplePath = path.join(opts.samplesDir, batch.file_name);
    const fileExists = fs.existsSync(samplePath);

    const { rows: lineRows } = await client.query<{
      line_no: number;
      raw_text: string;
      line_ending: "lf" | "crlf" | "cr" | "none";
    }>(
      `SELECT line_no, raw_text, line_ending::text AS line_ending
       FROM raw_import_lines
       WHERE import_batch_id = $1::uuid
       ORDER BY line_no`,
      [batch.id],
    );

    checks.push(
      mkCheck("V6.line_count", "file", batch.file_name, batch.line_count, lineRows.length, {
        message: "import_batches.line_count vs raw_import_lines rows",
      }),
    );

    const term = { lf: "\n", crlf: "\r\n", cr: "\r", none: "" } as const;
    const rebuiltExact = Buffer.from(lineRows.map((l) => l.raw_text + term[l.line_ending]).join(""), "utf8");
    checks.push(
      mkCheck("V6.file_rebuild", "file", batch.file_name, batch.file_sha256, sha256(rebuiltExact), {
        message: "SHA-256 of raw_import_lines rebuild vs import_batches.file_sha256",
      }),
    );

    if (fileExists) {
      checks.push(
        mkCheck("V6.disk_match", "file", batch.file_name, batch.file_sha256, sha256(fs.readFileSync(samplePath)), {
          message: "On-disk sample still matches committed batch hash",
        }),
      );
    } else {
      checks.push(
        mkCheck("V6.disk_match", "file", batch.file_name, "present", "missing", {
          explained: true,
          message: `Sample missing at ${samplePath}`,
        }),
      );
    }

    const { rows: countRows } = await client.query<{
      workouts: string;
      exercises: string;
      sets: string;
      cardio: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM workouts WHERE import_batch_id = $1::uuid) AS workouts,
         (SELECT count(*)::text FROM workout_exercises we
            JOIN workouts w ON w.id = we.workout_id WHERE w.import_batch_id = $1::uuid) AS exercises,
         (SELECT count(*)::text FROM workout_sets ws
            JOIN workout_exercises we ON we.id = ws.workout_exercise_id
            JOIN workouts w ON w.id = we.workout_id WHERE w.import_batch_id = $1::uuid) AS sets,
         (SELECT count(*)::text FROM cardio_entries c
            JOIN workouts w ON w.id = c.workout_id WHERE w.import_batch_id = $1::uuid) AS cardio`,
      [batch.id],
    );
    const dbCounts = {
      workouts: Number(countRows[0]!.workouts),
      exercises: Number(countRows[0]!.exercises),
      sets: Number(countRows[0]!.sets),
      cardio: Number(countRows[0]!.cardio),
    };
    totalWorkouts += dbCounts.workouts;
    totalSetRows += dbCounts.sets;

    const expected = { workouts: 0, sets: 0, cardio: 0, exercises: 0 };
    if (fileExists) {
      const parsed = parseNotesFile(batch.file_name, fs.readFileSync(samplePath, "utf8"));
      const exclusions = conflictExclusions([parsed]);
      const { rows: existingFp } = await client.query<{ content_fingerprint: string }>(
        `SELECT content_fingerprint FROM workouts
         WHERE user_id = $1::uuid AND content_fingerprint IS NOT NULL
           AND import_batch_id <> $2::uuid`,
        [opts.userId, batch.id],
      );
      const priorFp = new Set(existingFp.map((r) => r.content_fingerprint));
      const seenInFile = new Set<string>();

      for (const s of parsed.sessions) {
        const key = `${parsed.fileName}:${s.startLine}`;
        if (exclusions.has(key) || !s.isoDate) continue;
        const fp = sessionBodyFingerprint(s.rawText, s.dateLine, s.titleRaw);
        if (priorFp.has(fp) || seenInFile.has(fp)) continue;
        seenInFile.add(fp);
        expected.workouts += 1;
        expected.exercises += s.exercises.length;
        expected.sets += s.exercises.reduce((n, e) => n + e.sets.reduce((m, set) => m + set.segments.length, 0), 0);
        expected.cardio += s.exercises.reduce((n, e) => n + e.cardio.length, 0);
      }
      expectedWorkouts += expected.workouts;
      expectedSetRows += expected.sets;
    }

    checks.push(
      mkCheck("V6.counts.workouts", "file", batch.file_name, expected.workouts, dbCounts.workouts, {
        message: "Workouts vs parser (exclusions + dup fingerprints removed)",
        explained: !fileExists,
      }),
    );
    checks.push(
      mkCheck("V6.counts.sets", "file", batch.file_name, expected.sets, dbCounts.sets, {
        message: "Set segments vs parser for kept sessions",
        explained: !fileExists,
      }),
    );
    checks.push(
      mkCheck("V6.counts.exercises", "file", batch.file_name, expected.exercises, dbCounts.exercises, {
        message: "workout_exercises vs parser blocks",
        explained: !fileExists,
      }),
    );
    checks.push(
      mkCheck("V6.counts.cardio", "file", batch.file_name, expected.cardio, dbCounts.cardio, {
        message: "cardio_entries vs parser cardio",
        explained: !fileExists,
      }),
    );

    const { rows: workouts } = await client.query<{
      id: string;
      performed_on: string;
      raw_text: string;
    }>(
      `SELECT w.id::text, w.performed_on::text, r.raw_text
       FROM workouts w
       JOIN raw_import_records r ON r.id = w.raw_import_record_id
       WHERE w.import_batch_id = $1::uuid`,
      [batch.id],
    );

    for (const w of workouts) {
      const { rows: exercises } = await client.query<{ original_label: string; implicit_name: boolean }>(
        `SELECT original_label, implicit_name FROM workout_exercises WHERE workout_id = $1::uuid`,
        [w.id],
      );
      const { rows: sets } = await client.query<{
        raw_set_text: string;
        source_line: number;
        segment_index: number;
      }>(
        `SELECT ws.raw_set_text, ws.source_line, ws.segment_index
         FROM workout_sets ws
         JOIN workout_exercises we ON we.id = ws.workout_exercise_id
         WHERE we.workout_id = $1::uuid`,
        [w.id],
      );

      for (const ex of exercises) {
        if (ex.implicit_name) continue;
        if (!sessionContainsLine(w.raw_text, ex.original_label)) {
          roundTripDiffs.push({
            file: batch.file_name,
            workoutId: w.id,
            date: w.performed_on,
            reason: `exercise label missing: ${ex.original_label.slice(0, 80)}`,
          });
        }
      }

      const seenLines = new Set<number>();
      for (const set of sets) {
        if (set.segment_index !== 1 || seenLines.has(set.source_line)) continue;
        seenLines.add(set.source_line);
        if (!sessionContainsLine(w.raw_text, set.raw_set_text)) {
          roundTripDiffs.push({
            file: batch.file_name,
            workoutId: w.id,
            date: w.performed_on,
            reason: `set missing L${set.source_line}: ${set.raw_set_text.slice(0, 80)}`,
          });
        }
      }
    }
  }

  checks.push(
    mkCheck("V6.counts.total_workouts", "batch", opts.userId, expectedWorkouts, totalWorkouts),
  );
  checks.push(
    mkCheck("V6.counts.total_sets", "batch", opts.userId, expectedSetRows, totalSetRows),
  );
  checks.push(
    mkCheck("V6.round_trip", "batch", opts.userId, 0, roundTripDiffs.length, {
      message: "Exercise labels + set lines must appear verbatim in raw session text",
      details: roundTripDiffs.slice(0, maxDiff),
    }),
  );

  if (fs.existsSync(opts.samplesDir)) {
    checks.push(...(await checkHistograms(client, opts)));
  }

  return finish(checks);
}

function finish(checks: Check[]): ValidationReport {
  return {
    generatedAt: new Date().toISOString(),
    parserVersion: PARSER_VERSION,
    checks,
    summary: summarize(checks),
  };
}

/**
 * Exact line match, or fragment (cardio names stripped from a longer line;
 * partner-ladder lines split into multiple set rows sharing one source line).
 */
function sessionContainsLine(rawText: string, line: string): boolean {
  const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
  const want = collapse(line);
  if (!want) return true;
  const words = want.split(" ").filter(Boolean);
  return rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => collapse(l))
    .filter(Boolean)
    .some((l) => {
      if (l === want || l.includes(want)) return true;
      // Derived cardio names drop middle tokens ("1 hour 30 min treadmill" → "1 hour treadmill").
      let idx = 0;
      for (const w of words) {
        const found = l.indexOf(w, idx);
        if (found < 0) return false;
        idx = found + w.length;
      }
      return true;
    });
}

async function checkNoOrphans(client: pg.PoolClient, userId: string): Promise<Check[]> {
  const { rows: orphanSets } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid
       AND NOT EXISTS (SELECT 1 FROM workout_exercises x WHERE x.id = ws.workout_exercise_id)`,
    [userId],
  );
  // The JOIN already guarantees exercise exists; keep a true orphan probe:
  const { rows: trueOrphanSets } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM workout_sets ws
     WHERE NOT EXISTS (SELECT 1 FROM workout_exercises we WHERE we.id = ws.workout_exercise_id)`,
  );
  void orphanSets;

  const { rows: danglingSetFk } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM raw_import_lines l
     JOIN import_batches b ON b.id = l.import_batch_id
     WHERE b.user_id = $1::uuid AND l.committed_set_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM workout_sets ws WHERE ws.id = l.committed_set_id)`,
    [userId],
  );
  const { rows: workoutsWithoutRecord } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM workouts w
     WHERE w.user_id = $1::uuid AND w.source = 'import'
       AND (w.raw_import_record_id IS NULL OR NOT EXISTS (
         SELECT 1 FROM raw_import_records r WHERE r.id = w.raw_import_record_id
       ))`,
    [userId],
  );

  return [
    mkCheck("V6.no_orphans.sets", "batch", userId, 0, Number(trueOrphanSets[0]!.n)),
    mkCheck("V6.no_orphans.line_set_fk", "batch", userId, 0, Number(danglingSetFk[0]!.n)),
    mkCheck("V6.no_orphans.workout_record", "batch", userId, 0, Number(workoutsWithoutRecord[0]!.n)),
  ];
}

async function checkLineLinks(client: pg.PoolClient, userId: string): Promise<Check[]> {
  const { rows: setLinks } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid
       AND (ws.raw_import_line_id IS NULL
            OR NOT EXISTS (SELECT 1 FROM raw_import_lines l WHERE l.id = ws.raw_import_line_id))`,
    [userId],
  );
  const { rows: committedSets } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM raw_import_lines l
     JOIN import_batches b ON b.id = l.import_batch_id
     WHERE b.user_id = $1::uuid
       AND l.line_class = 'set'
       AND l.disposition = 'committed'
       AND l.committed_set_id IS NULL`,
    [userId],
  );

  return [
    mkCheck("V6.line_links.set_to_raw", "batch", userId, 0, Number(setLinks[0]!.n)),
    mkCheck("V6.line_links.raw_set_committed", "batch", userId, 0, Number(committedSets[0]!.n)),
  ];
}

async function checkDates(client: pg.PoolClient, userId: string): Promise<Check[]> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM workouts
     WHERE user_id = $1::uuid
       AND (performed_on IS NULL OR original_date_text IS NULL OR btrim(original_date_text) = ''
            OR date_certainty IS NULL)`,
    [userId],
  );
  return [mkCheck("V6.dates.populated", "batch", userId, 0, Number(rows[0]!.n))];
}

async function checkNulls(client: pg.PoolClient, userId: string): Promise<Check[]> {
  const { rows: bad } = await client.query<{ source_line: number; raw_set_text: string }>(
    `SELECT ws.source_line, ws.raw_set_text
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid
       AND ws.reps = 0
       AND ws.raw_segment_text !~ '(^|[^0-9.])0(\\.0)?([^0-9.]|$)'
     LIMIT 20`,
    [userId],
  );
  return [
    mkCheck("V6.nulls.no_fake_zero_reps", "batch", userId, 0, bad.length, {
      message: "reps=0 only when 0 appears in the segment text",
      details: bad,
    }),
  ];
}

async function checkHistograms(client: pg.PoolClient, opts: DbReadbackOptions): Promise<Check[]> {
  const { rows } = await client.query<{ weight_sum: string; rep_sum: string }>(
    `SELECT
       coalesce(sum(ws.weight_logged), 0)::text AS weight_sum,
       coalesce(sum(ws.reps), 0)::text AS rep_sum
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid`,
    [opts.userId],
  );

  let weightSum = 0;
  let repSum = 0;

  const { rows: fps } = await client.query<{ content_fingerprint: string }>(
    `SELECT content_fingerprint FROM workouts
     WHERE user_id = $1::uuid AND content_fingerprint IS NOT NULL`,
    [opts.userId],
  );
  const committed = new Set(fps.map((r) => r.content_fingerprint));
  // Overlap sheets share fingerprints — count each committed body once.
  const counted = new Set<string>();

  const files = fs
    .readdirSync(opts.samplesDir)
    .filter((f) => /^datasheet-\d+\.txt$/.test(f))
    .sort();

  const parsedFiles = files.map((f) => parseNotesFile(f, fs.readFileSync(path.join(opts.samplesDir, f), "utf8")));
  const exclusions = conflictExclusions(parsedFiles);

  for (const parsed of parsedFiles) {
    for (const s of parsed.sessions) {
      if (exclusions.has(`${parsed.fileName}:${s.startLine}`)) continue;
      const fp = sessionBodyFingerprint(s.rawText, s.dateLine, s.titleRaw);
      if (!committed.has(fp) || counted.has(fp)) continue;
      counted.add(fp);
      for (const e of s.exercises) {
        for (const set of e.sets) {
          for (const seg of set.segments) {
            if (seg.weight != null) weightSum += seg.weight;
            if (seg.reps != null) repSum += seg.reps;
          }
        }
      }
    }
  }

  const dbWeight = Number(rows[0]!.weight_sum);
  const dbRep = Number(rows[0]!.rep_sum);
  const round2 = (n: number) => Math.round(n * 100) / 100;

  return [
    mkCheck("V6.histograms.weight_sum", "batch", opts.userId, round2(weightSum), round2(dbWeight), {
      message: "Σ weight_logged vs parser for committed fingerprints",
    }),
    mkCheck("V6.histograms.rep_sum", "batch", opts.userId, round2(repSum), round2(dbRep), {
      message: "Σ reps vs parser for committed fingerprints",
    }),
  ];
}
