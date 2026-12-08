export type CheckStatus = "pass" | "fail" | "explained" | "info";

export interface Check {
  /** e.g. "V2.sessions", see docs/IMPORT_VALIDATION.md */
  code: string;
  scope: "batch" | "file" | "session" | "line";
  scopeRef?: string;
  expected: unknown;
  actual: unknown;
  status: CheckStatus;
  message?: string;
  /** Machine-readable details (e.g. the first N offending lines) */
  details?: unknown;
  /** True when the item cannot be auto-resolved and needs the user's decision (listed in reports) */
  needsDecision?: boolean;
}

export interface ValidationReport {
  generatedAt: string;
  parserVersion: string;
  checks: Check[];
  summary: { pass: number; fail: number; explained: number; info: number };
}

export function summarize(checks: Check[]): ValidationReport["summary"] {
  const s = { pass: 0, fail: 0, explained: 0, info: 0 };
  for (const c of checks) s[c.status]++;
  return s;
}

export function mkCheck(
  code: string,
  scope: Check["scope"],
  scopeRef: string | undefined,
  expected: unknown,
  actual: unknown,
  opts: { explained?: boolean; message?: string; details?: unknown; info?: boolean; needsDecision?: boolean } = {},
): Check {
  const equal = JSON.stringify(expected) === JSON.stringify(actual);
  const status: CheckStatus = opts.info ? "info" : equal ? "pass" : opts.explained ? "explained" : "fail";
  return { code, scope, scopeRef, expected, actual, status, message: opts.message, details: opts.details, needsDecision: opts.needsDecision };
}
