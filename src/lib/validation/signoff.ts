import fs from "node:fs";
import path from "node:path";
import type pg from "pg";
import { loadReviews, sessionKey, type ReviewFile } from "./reviewStore";
import type { Check, ValidationReport } from "./types";

export type SignoffVerdict = "accepted" | "accepted_with_exceptions" | "rejected";

function mapScope(scope: Check["scope"]): "batch" | "file" | "record" | "line" | "set" {
  if (scope === "session") return "record";
  return scope;
}

function mapCheckStatus(status: Check["status"]): "pass" | "fail" | "explained" | null {
  if (status === "info") return null;
  return status;
}

function runStatusFromChecks(
  checks: Check[],
): "passed" | "passed_with_explained_differences" | "failed" {
  if (checks.some((c) => c.status === "fail")) return "failed";
  if (checks.some((c) => c.status === "explained")) return "passed_with_explained_differences";
  return "passed";
}

function batchValidationStatus(
  runStatus: "passed" | "passed_with_explained_differences" | "failed",
  signedOff: boolean,
): "failed" | "passed_with_explained_differences" | "passed" | "signed_off" {
  if (signedOff) return "signed_off";
  if (runStatus === "failed") return "failed";
  if (runStatus === "passed_with_explained_differences") return "passed_with_explained_differences";
  return "passed";
}

/** Persist one V6 validation_run (+ checks) per committed batch, keyed by file-scoped checks. */
export async function persistDbReadbackRuns(
  client: pg.PoolClient,
  userId: string,
  report: ValidationReport,
): Promise<{ runIds: string[]; status: ReturnType<typeof runStatusFromChecks> }> {
  const overall = runStatusFromChecks(report.checks.filter((c) => c.status !== "info"));
  const started = new Date(report.generatedAt);
  const finished = new Date();

  const { rows: batches } = await client.query<{ id: string; file_name: string }>(
    `SELECT id::text, file_name FROM import_batches
     WHERE user_id = $1::uuid AND status = 'committed'
     ORDER BY file_name`,
    [userId],
  );

  const runIds: string[] = [];
  for (const batch of batches) {
    const batchChecks = report.checks.filter((c) => {
      if (c.status === "info") return false;
      if (c.scope === "batch") return true;
      if (c.scopeRef === batch.file_name) return true;
      if (c.scopeRef?.startsWith(`${batch.file_name}:`)) return true;
      // Global structural checks (orphans, dates, nulls) attach to every batch as evidence
      if (!c.scopeRef || c.scopeRef === userId) return true;
      return false;
    });

    const status = runStatusFromChecks(batchChecks.length ? batchChecks : report.checks);
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO validation_runs (
         import_batch_id, stage, parser_version, status, started_at, finished_at, summary
       ) VALUES (
         $1::uuid, 'V6_db_readback', $2, $3::validation_run_status, $4, $5, $6::jsonb
       ) RETURNING id::text`,
      [
        batch.id,
        report.parserVersion,
        status,
        started.toISOString(),
        finished.toISOString(),
        JSON.stringify({
          pass: batchChecks.filter((c) => c.status === "pass").length,
          fail: batchChecks.filter((c) => c.status === "fail").length,
          explained: batchChecks.filter((c) => c.status === "explained").length,
          overall,
        }),
      ],
    );
    const runId = rows[0]!.id;
    runIds.push(runId);

    for (const c of batchChecks) {
      const st = mapCheckStatus(c.status);
      if (!st) continue;
      await client.query(
        `INSERT INTO validation_checks (
           validation_run_id, check_code, scope, scope_ref, expected, actual, status, details
         ) VALUES (
           $1::uuid, $2, $3::check_scope, $4, $5::jsonb, $6::jsonb, $7::check_status, $8::jsonb
         )`,
        [
          runId,
          c.code,
          mapScope(c.scope),
          c.scopeRef ?? null,
          JSON.stringify(c.expected ?? null),
          JSON.stringify(c.actual ?? null),
          st,
          c.details != null || c.message
            ? JSON.stringify({ message: c.message, details: c.details })
            : null,
        ],
      );
    }

    await client.query(
      `UPDATE import_batches
       SET validation_status = $1::validation_status, updated_at = now()
       WHERE id = $2::uuid AND validation_status <> 'signed_off'`,
      [batchValidationStatus(status, false), batch.id],
    );
  }

  return { runIds, status: overall };
}

export function loadSampledSessionKeys(
  verificationDir = "data-private/verification",
  seed = 20260101,
): { keys: string[]; review: ReviewFile | null } {
  const reviewPath = path.resolve(verificationDir, `review-seed-${seed}.json`);
  if (!fs.existsSync(reviewPath)) return { keys: [], review: null };
  const review = loadReviews(reviewPath, seed, "unknown");
  const keys = Object.entries(review.reviews)
    .filter(([, r]) => r.status === "matches" || r.status === "mismatch" || r.status === "unsure")
    .map(([k]) => k);
  return { keys, review };
}

/** Map V8 review keys `file:startLine` → raw_import_records.id */
export async function resolveSampledRecordIds(
  client: pg.PoolClient,
  userId: string,
  keys: string[],
): Promise<string[]> {
  const ids: string[] = [];
  for (const key of keys) {
    const idx = key.lastIndexOf(":");
    if (idx < 0) continue;
    const fileName = key.slice(0, idx);
    const startLine = Number(key.slice(idx + 1));
    if (!Number.isFinite(startLine)) continue;
    const { rows } = await client.query<{ id: string }>(
      `SELECT r.id::text
       FROM raw_import_records r
       JOIN import_batches b ON b.id = r.import_batch_id
       WHERE b.user_id = $1::uuid AND b.file_name = $2 AND r.start_line = $3
         AND r.record_kind = 'session'
       LIMIT 1`,
      [userId, fileName, startLine],
    );
    if (rows[0]) ids.push(rows[0].id);
  }
  return ids;
}

export interface SignOffOptions {
  userId: string;
  verdict: SignoffVerdict;
  exceptions?: string;
  sampledRecordIds: string[];
  /** When true, refuse if latest V6-equivalent status would be failed */
  requirePassed?: boolean;
}

export async function signOffCommittedBatches(
  client: pg.PoolClient,
  opts: SignOffOptions,
): Promise<{ signed: number; batchIds: string[] }> {
  if (opts.verdict === "accepted_with_exceptions" && !opts.exceptions?.trim()) {
    throw new Error("accepted_with_exceptions requires --exceptions text");
  }

  const { rows: batches } = await client.query<{
    id: string;
    file_name: string;
    validation_status: string;
  }>(
    `SELECT id::text, file_name, validation_status::text
     FROM import_batches
     WHERE user_id = $1::uuid AND status = 'committed'
     ORDER BY file_name`,
    [opts.userId],
  );

  if (opts.requirePassed !== false) {
    const blocked = batches.filter((b) => b.validation_status === "failed" || b.validation_status === "not_run");
    if (blocked.length) {
      throw new Error(
        `Cannot sign off: ${blocked.length} batch(es) are ${blocked.map((b) => `${b.file_name}=${b.validation_status}`).join(", ")}. Run validate:signoff persist first (or validate:db --persist).`,
      );
    }
  }

  const batchIds: string[] = [];
  for (const batch of batches) {
    const sampledForBatch = opts.sampledRecordIds; // full sample list stored on each batch sign-off
    await client.query(
      `INSERT INTO validation_signoffs (
         user_id, import_batch_id, verdict, sampled_record_ids, exceptions, signed_at
       ) VALUES (
         $1::uuid, $2::uuid, $3::signoff_verdict, $4::uuid[], $5, now()
       )`,
      [
        opts.userId,
        batch.id,
        opts.verdict,
        sampledForBatch,
        opts.exceptions?.trim() || null,
      ],
    );
    if (opts.verdict !== "rejected") {
      await client.query(
        `UPDATE import_batches
         SET validation_status = 'signed_off'::validation_status, updated_at = now()
         WHERE id = $1::uuid`,
        [batch.id],
      );
    } else {
      await client.query(
        `UPDATE import_batches
         SET validation_status = 'failed'::validation_status, updated_at = now()
         WHERE id = $1::uuid`,
        [batch.id],
      );
    }
    batchIds.push(batch.id);
  }

  return { signed: batchIds.length, batchIds };
}

export { sessionKey };
