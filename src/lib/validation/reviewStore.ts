/**
 * Storage for human spot-check reviews (V8). Pure helpers + atomic file persistence.
 * Reviews are keyed by file + start line and carry a hash of the original session text,
 * so a review made against different source text is reported as stale, never silently reused.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export type ReviewStatus = "matches" | "mismatch" | "unsure";
export const REVIEW_STATUSES: ReviewStatus[] = ["matches", "mismatch", "unsure"];

export interface Review {
  status: ReviewStatus | null;
  comment: string;
  textSha256: string;
  updatedAt: string;
}

export interface ReviewFile {
  seed: number;
  parserVersion: string;
  reviews: Record<string, Review>;
}

export const MAX_COMMENT = 5000;

export const sessionKey = (file: string, startLine: number) => `${file}:${startLine}`;
export const hashText = (t: string) => createHash("sha256").update(t).digest("hex");

export function loadReviews(file: string, seed: number, parserVersion: string): ReviewFile {
  if (fs.existsSync(file)) {
    const data = JSON.parse(fs.readFileSync(file, "utf8")) as ReviewFile;
    if (data && typeof data === "object" && data.reviews) return { ...data, parserVersion: data.parserVersion ?? parserVersion };
  }
  return { seed, parserVersion, reviews: {} };
}

export function saveReviews(file: string, data: ReviewFile): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, file); // atomic: a crash never leaves a half-written review file
}

export function applyReview(
  data: ReviewFile,
  key: string,
  textSha256: string,
  input: { status?: unknown; comment?: unknown },
  now = new Date(),
): Review {
  const prev = data.reviews[key];
  let status: ReviewStatus | null = prev?.status ?? null;
  if (input.status !== undefined) {
    if (input.status === null || input.status === "") status = null;
    else if (REVIEW_STATUSES.includes(input.status as ReviewStatus)) status = input.status as ReviewStatus;
    else throw new Error("invalid status");
  }
  let comment = prev?.comment ?? "";
  if (input.comment !== undefined) {
    if (typeof input.comment !== "string") throw new Error("invalid comment");
    if (input.comment.length > MAX_COMMENT) throw new Error("comment too long");
    comment = input.comment;
  }
  const review: Review = { status, comment, textSha256, updatedAt: now.toISOString() };
  data.reviews[key] = review;
  return review;
}

export function summarizeReviews(data: ReviewFile, total: number, currentHashes: Record<string, string>) {
  const s = { total, matches: 0, mismatch: 0, unsure: 0, unreviewed: 0, stale: 0, commentsWithoutStatus: 0 };
  for (const [k, h] of Object.entries(currentHashes)) {
    const r = data.reviews[k];
    if (r && r.textSha256 !== h) s.stale++;
    const st = r && r.textSha256 === h ? r.status : null;
    if (st === "matches") s.matches++;
    else if (st === "mismatch") s.mismatch++;
    else if (st === "unsure") s.unsure++;
    else s.unreviewed++;
    if (r && !r.status && r.comment.trim()) s.commentsWithoutStatus++;
  }
  return s;
}
