import { collapseWeekdayKey, normalizeTitleKey } from "./titleKeys";
import { addDaysIso, isoWeekday } from "../workouts/paths";

export type SessionHistoryRow = {
  title: string;
  performedOn: string;
};

export type StylePrediction = {
  key: string;
  displayTitle: string;
  score: number;
  reasons: string[];
};

/** Default weights — used when this weekday has no clear habit yet. */
const W_WEEKDAY = 3.2;
const W_SEQUENCE = 2.6;
const W_GAP = 0.9;
const W_RECOVERY = 1.8;
/** Stronger when weekday structure is on — habit shouldn’t force a same-day repeat. */
const W_RECOVERY_STRUCTURED = 4.2;

/**
 * When a weekday habit is established, structure wins: sequence/gap become
 * soft tiebreakers so any user’s split stays stable (not just one person’s data).
 */
const W_WEEKDAY_STRUCTURED = 5.5;
const W_SEQUENCE_STRUCTURED = 0.75;
const W_GAP_STRUCTURED = 0.35;
/** Extra bump for the top weekday habit so runners-up can’t overturn it via sequence. */
const W_WEEKDAY_LEADER = 1.85;

/**
 * Adaptive “what should I train” scorer from raw session history.
 * Prefers noticed weekday structure when it exists; otherwise leans on
 * session-to-session sequence and recovery — same idea as recommenders, no neural net.
 */
export function predictTrainingStyle(
  history: SessionHistoryRow[],
  asOf: string,
): StylePrediction | null {
  const rows = history
    .map((h) => ({
      title: h.title.trim(),
      performedOn: h.performedOn.slice(0, 10),
      key: collapseWeekdayKey(h.title),
    }))
    .filter((h) => h.title && h.key && h.key !== "(untitled)" && h.performedOn < asOf)
    .sort((a, b) => a.performedOn.localeCompare(b.performedOn));

  if (!rows.length) return null;

  const titleCounts = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (!titleCounts.has(r.key)) titleCounts.set(r.key, new Map());
    const m = titleCounts.get(r.key)!;
    m.set(r.title, (m.get(r.title) ?? 0) + 1);
  }
  const displayByKey = new Map<string, { title: string; n: number }>();
  for (const [key, counts] of titleCounts) {
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (best) displayByKey.set(key, { title: best[0], n: best[1] });
  }

  const dow = isoWeekday(asOf);
  const onDow = rows.filter((r) => isoWeekday(r.performedOn) === dow);
  const weekdayTotals = new Map<string, number>();
  for (const r of onDow) weekdayTotals.set(r.key, (weekdayTotals.get(r.key) ?? 0) + 1);
  const weekdayN = onDow.length || 1;

  const weekdayRanked = [...weekdayTotals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const topWeekday = weekdayRanked[0];
  const topShare = topWeekday ? topWeekday[1] / weekdayN : 0;
  // Established habit for this weekday — works for any user’s split once enough data exists.
  const structuredWeekday =
    !!topWeekday && (topWeekday[1] >= 3 || (topWeekday[1] >= 2 && topShare >= 0.4));

  const wWeekday = structuredWeekday ? W_WEEKDAY_STRUCTURED : W_WEEKDAY;
  const wSequence = structuredWeekday ? W_SEQUENCE_STRUCTURED : W_SEQUENCE;
  const wGap = structuredWeekday ? W_GAP_STRUCTURED : W_GAP;

  const transitions = new Map<string, Map<string, number>>();
  for (let i = 1; i < rows.length; i++) {
    const from = rows[i - 1]!.key;
    const to = rows[i]!.key;
    if (!transitions.has(from)) transitions.set(from, new Map());
    const m = transitions.get(from)!;
    m.set(to, (m.get(to) ?? 0) + 1);
  }

  const last = rows[rows.length - 1]!;
  const fromLast = transitions.get(last.key);
  const fromLastTotal = fromLast
    ? [...fromLast.values()].reduce((a, b) => a + b, 0)
    : 0;

  const yesterday = addDaysIso(asOf, -1);
  const yKeys = new Set(rows.filter((r) => r.performedOn === yesterday).map((r) => r.key));

  const lastDone = new Map<string, string>();
  for (const r of rows) lastDone.set(r.key, r.performedOn);

  const leaderBlockedByRecovery =
    structuredWeekday &&
    !!topWeekday &&
    (yKeys.has(topWeekday[0]) || [...yKeys].some((yk) => sharesFocus(yk, topWeekday[0])));

  // Prefer styles that have shown up on this weekday. If the usual pick was trained
  // yesterday, open the door to sequence alternatives so we don’t force a repeat.
  const candidates = new Set<string>(
    structuredWeekday && !leaderBlockedByRecovery
      ? weekdayTotals.keys()
      : [
          ...weekdayTotals.keys(),
          ...(fromLast ? fromLast.keys() : []),
          ...displayByKey.keys(),
        ],
  );

  const scored: StylePrediction[] = [];
  for (const key of candidates) {
    const reasons: string[] = [];
    let score = 0;

    const wd = weekdayTotals.get(key) ?? 0;
    if (wd > 0) {
      score += (wd / weekdayN) * wWeekday;
      reasons.push(`usual for this weekday (${wd}×)`);
      if (structuredWeekday && topWeekday && key === topWeekday[0] && !leaderBlockedByRecovery) {
        score += W_WEEKDAY_LEADER;
      }
    }

    if (fromLast && fromLastTotal > 0) {
      const seq = fromLast.get(key) ?? 0;
      if (seq > 0) {
        score += (seq / fromLastTotal) * wSequence;
        if (!structuredWeekday || key === topWeekday?.[0]) {
          reasons.push(`often follows ${displayByKey.get(last.key)?.title ?? last.title}`);
        }
      }
    }

    const lastWhen = lastDone.get(key);
    if (lastWhen) {
      const gap = daysBetween(lastWhen, asOf);
      if (gap >= 3) {
        score += Math.min(2.2, (gap - 2) * 0.35) * wGap;
        if (gap >= 5 && (!structuredWeekday || key === topWeekday?.[0])) {
          reasons.push(`last time ${gap} days ago`);
        }
      }
    } else if (!structuredWeekday) {
      score += 0.4;
    }

    if (yKeys.has(key) || [...yKeys].some((yk) => sharesFocus(yk, key))) {
      score -= structuredWeekday ? W_RECOVERY_STRUCTURED : W_RECOVERY;
      reasons.push("trained recently — lighter priority");
    }

    if (score <= 0.05) continue;
    scored.push({
      key,
      displayTitle: key === "cardio" ? "Cardio" : (displayByKey.get(key)?.title ?? key),
      score,
      reasons: reasons.slice(0, 3),
    });
  }

  scored.sort((a, b) => b.score - a.score || a.displayTitle.localeCompare(b.displayTitle));
  return scored[0] ?? null;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T12:00:00Z`);
  const b = Date.parse(`${toIso}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function sharesFocus(a: string, b: string): boolean {
  if (a === b) return true;
  const ta = new Set(normalizeTitleKey(a).split(", ").filter(Boolean));
  const tb = normalizeTitleKey(b).split(", ").filter(Boolean);
  return tb.some((t) => ta.has(t));
}
