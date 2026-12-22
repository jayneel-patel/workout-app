import type pg from "pg";
import type { MuscleGroup } from "../catalog/muscleGroups";
import {
  classifyPplDay,
  formatSessionTitle,
  inferMusclesFromExercises,
  resolveSessionTitleStyle,
  type PplDay,
} from "./naming";
import { LOCAL_SEED_USER_ID } from "../db/seed";
import type { TemplateRow } from "../templates/templates";
import { listTemplates } from "../templates/templates";
import {
  addDaysIso,
  DEFAULT_USER_TIMEZONE,
  isoWeekday,
  isoWeekdayName,
  todayIso,
} from "../workouts/paths";
import { predictTrainingStyle } from "./predictStyle";
import {
  collapseWeekdayKey,
  normalizeTitleKey,
  tokenMatches,
} from "./titleKeys";

export { collapseWeekdayKey, normalizeTitleKey } from "./titleKeys";

export interface TodaySuggestion {
  templateId: string | null;
  templateName: string;
  reason: string;
  /** PPL bucket when rotation fallback was used */
  dueDay: PplDay | null;
  recentTitles: string[];
  source: "style" | "weekday" | "rotation" | "split";
  asOf: string;
}

export interface WeekdayTitleCount {
  title: string;
  count: number;
}

/**
 * Pick the usual title for a weekday when history is strong enough.
 * Collapses near-duplicate titles from logged sessions.
 */
export function dominantWeekdayTitle(
  rows: WeekdayTitleCount[],
): { title: string; count: number; share: number; total: number } | null {
  const cleaned = rows
    .map((r) => ({ title: r.title.trim(), count: r.count }))
    .filter((r) => r.title.length > 0 && r.count > 0);
  if (!cleaned.length) return null;

  const total = cleaned.reduce((n, r) => n + r.count, 0);
  type Bucket = { count: number; display: string; displayCount: number };
  const groups = new Map<string, Bucket>();

  for (const row of cleaned) {
    const key = collapseWeekdayKey(row.title);
    const cur = groups.get(key);
    if (!cur) {
      groups.set(key, { count: row.count, display: row.title, displayCount: row.count });
    } else {
      cur.count += row.count;
      if (row.count > cur.displayCount) {
        cur.display = row.title;
        cur.displayCount = row.count;
      }
    }
  }

  const ranked = [...groups.entries()].sort(
    (a, b) => b[1].count - a[1].count || a[1].display.localeCompare(b[1].display),
  );
  const top = ranked[0];
  if (!top) return null;
  const [, bucket] = top;
  const share = bucket.count / total;
  const display = top[0] === "cardio" ? "Cardio" : bucket.display;

  if (bucket.count >= 3 || (bucket.count >= 2 && share >= 0.45)) {
    return { title: display, count: bucket.count, share, total };
  }
  return null;
}

/** Match a historical title to a template name (exact / fuzzy). */
export function matchTemplateForTitle(templates: TemplateRow[], title: string): TemplateRow | null {
  const key = normalizeTitleKey(title);
  const exact = templates.find((t) => normalizeTitleKey(t.name) === key);
  if (exact) return exact;

  const collapsed = collapseWeekdayKey(title);
  const collapsedHit = templates.find((t) => collapseWeekdayKey(t.name) === collapsed);
  if (collapsedHit) return collapsedHit;

  const tokens = key.split(/,\s*/).filter(Boolean);
  if (!tokens.length) return null;

  let best: { t: TemplateRow; score: number } | null = null;
  for (const t of templates) {
    const n = normalizeTitleKey(t.name);
    const tTokens = n.split(/,\s*/).filter(Boolean);
    const overlap = tokens.filter((tok) => tTokens.some((x) => tokenMatches(tok, x))).length;
    const score = overlap / Math.max(tokens.length, tTokens.length);
    if (score >= 0.5 && (!best || score > best.score)) best = { t, score };
  }
  return best?.t ?? null;
}

/**
 * Suggest today's session from training-style prediction (weekday + sequence + recovery),
 * then weekday-only / PPL fallbacks when history is thin.
 */
export async function suggestTodayTemplate(
  client: pg.PoolClient,
  userId: string,
  opts?: { asOf?: string },
): Promise<TodaySuggestion | null> {
  const templates = await listTemplates(client, userId);
  if (!templates.length) return null;

  const { rows: prefRows } = await client.query<{
    preferences: Record<string, unknown>;
    timezone: string | null;
  }>(`SELECT preferences, timezone FROM users WHERE id = $1::uuid`, [userId]);

  const timeZone = prefRows[0]?.timezone?.trim() || DEFAULT_USER_TIMEZONE;
  const asOf = opts?.asOf && /^\d{4}-\d{2}-\d{2}$/.test(opts.asOf) ? opts.asOf : todayIso(timeZone);

  const { ensureActiveRotation } = await import("../rotations/rotations");
  const activeSplit = await ensureActiveRotation(client, userId, { asOf });
  if (activeSplit?.today && !activeSplit.today.alreadyLogged) {
    const label = activeSplit.today.templateName ?? activeSplit.today.label;
    return {
      templateId: activeSplit.today.templateId,
      templateName: label,
      reason: activeSplit.today.reason,
      dueDay: /cardio/i.test(activeSplit.today.label) ? "Cardio" : null,
      recentTitles: [],
      source: "split",
      asOf,
    };
  }
  if (activeSplit?.today?.alreadyLogged) return null;
  const style = resolveSessionTitleStyle(prefRows[0]?.preferences, {
    isSeedUser: userId === LOCAL_SEED_USER_ID,
  });

  const lookbackFrom = addDaysIso(asOf, -800);
  const recentFrom = addDaysIso(asOf, -21);
  const dayName = isoWeekdayName(asOf);
  const dow = isoWeekday(asOf);

  const { rows: historyRows } = await client.query<{
    title: string;
    performed_on: string;
  }>(
    `SELECT COALESCE(NULLIF(trim(w.title_raw), ''), '(untitled)') AS title,
            w.performed_on::text AS performed_on
     FROM workouts w
     WHERE w.user_id = $1::uuid
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND w.performed_on >= $2::date
       AND w.performed_on < $3::date
     ORDER BY w.performed_on ASC`,
    [userId, lookbackFrom, asOf],
  );

  const { rows: recent } = await client.query<{
    title_raw: string | null;
    title_muscle_groups: MuscleGroup[] | null;
    performed_on: string;
    exercise_muscles: MuscleGroup[] | null;
  }>(
    `SELECT w.title_raw, w.title_muscle_groups, w.performed_on::text,
            array_agg(e.primary_muscle_group ORDER BY we.exercise_order)
              FILTER (WHERE e.primary_muscle_group IS NOT NULL) AS exercise_muscles
     FROM workouts w
     LEFT JOIN workout_exercises we ON we.workout_id = w.id
     LEFT JOIN exercises e ON e.id = we.exercise_id
     WHERE w.user_id = $1::uuid
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND w.performed_on >= $2::date
       AND w.performed_on < $3::date
     GROUP BY w.id
     ORDER BY w.performed_on DESC
     LIMIT 12`,
    [userId, recentFrom, asOf],
  );

  const recentTitles = recent
    .map((r) => r.title_raw)
    .filter((t): t is string => !!t?.trim())
    .slice(0, 5);

  const prediction = predictTrainingStyle(
    historyRows.map((r) => ({ title: r.title, performedOn: r.performed_on })),
    asOf,
  );

  if (prediction && prediction.score >= 1.1) {
    const match = matchTemplateForTitle(templates, prediction.displayTitle);
    const reasonBits = prediction.reasons.length
      ? prediction.reasons.join(" · ")
      : "learned from your training history";
    const usual = prediction.displayTitle === "(untitled)" ? dayName : prediction.displayTitle;

    if (match) {
      return {
        templateId: match.id,
        templateName: match.name,
        reason: reasonBits,
        dueDay: /cardio/i.test(usual) ? "Cardio" : null,
        recentTitles,
        source: "style",
        asOf,
      };
    }

    return {
      templateId: null,
      templateName: usual,
      reason: `${reasonBits} — no matching plan yet`,
      dueDay: /cardio/i.test(usual) ? "Cardio" : null,
      recentTitles,
      source: "style",
      asOf,
    };
  }

  // Thin-history fallback: weekday counts only.
  const weekdayRows = historyRows
    .filter((r) => isoWeekday(r.performed_on.slice(0, 10)) === dow)
    .reduce<Map<string, number>>((m, r) => {
      m.set(r.title, (m.get(r.title) ?? 0) + 1);
      return m;
    }, new Map());

  const dominant = dominantWeekdayTitle(
    [...weekdayRows.entries()].map(([title, count]) => ({ title, count })),
  );

  if (dominant) {
    const match = matchTemplateForTitle(templates, dominant.title);
    const usual = dominant.title === "(untitled)" ? dayName : dominant.title;
    if (match) {
      return {
        templateId: match.id,
        templateName: match.name,
        reason: `${dayName}s are usually ${usual} for you (${dominant.count} of last ${dominant.total})`,
        dueDay: null,
        recentTitles,
        source: "weekday",
        asOf,
      };
    }

    return {
      templateId: null,
      templateName: usual,
      reason: `${dayName}s are usually ${usual} for you — no matching plan yet`,
      dueDay: /cardio/i.test(usual) ? "Cardio" : null,
      recentTitles,
      source: "weekday",
      asOf,
    };
  }

  const lastDone = new Map<PplDay, string>();
  for (const r of recent) {
    const muscles =
      r.title_muscle_groups && r.title_muscle_groups.length
        ? r.title_muscle_groups
        : inferMusclesFromExercises(r.exercise_muscles ?? []);
    if (!muscles.length) continue;
    const day = classifyPplDay(muscles);
    if (day === "Other") continue;
    if (!lastDone.has(day)) lastDone.set(day, r.performed_on);
  }

  const rotation: PplDay[] = ["Push", "Pull", "Legs", "Upper"];
  let due: PplDay | null = null;
  let oldest: string | null = null;
  for (const day of rotation) {
    const when = lastDone.get(day);
    if (!when) {
      due = day;
      break;
    }
    if (oldest == null || when < oldest) {
      oldest = when;
      due = day;
    }
  }

  const match = pickTemplateForDay(templates, due, style);
  if (!match) {
    const first = templates[0]!;
    return {
      templateId: first.id,
      templateName: first.name,
      reason: `Still learning your style — start with ${first.name}`,
      dueDay: due,
      recentTitles,
      source: "rotation",
      asOf,
    };
  }

  const last = due ? lastDone.get(due) : null;
  return {
    templateId: match.id,
    templateName: match.name,
    reason: last
      ? `Still learning your style — ${match.name} looks due (last ${formatFriendlyDay(last)})`
      : `Still learning your style — ${match.name} hasn’t shown up recently`,
    dueDay: due,
    recentTitles,
    source: "rotation",
    asOf,
  };
}

function formatFriendlyDay(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function pickTemplateForDay(
  templates: TemplateRow[],
  due: PplDay | null,
  style: "muscle_list" | "ppl",
): TemplateRow | null {
  if (!due) return templates[0] ?? null;

  const wanted =
    style === "ppl"
      ? due
      : formatSessionTitle(
          due === "Push"
            ? ["chest", "triceps"]
            : due === "Pull"
              ? ["biceps", "lats"]
              : due === "Upper"
                ? ["side_delts", "upper_back"]
                : ["quads", "hamstrings"],
          "muscle_list",
        );

  const exact = templates.find((t) => t.name.toLowerCase() === wanted.toLowerCase());
  if (exact) return exact;

  return (
    matchTemplateForTitle(templates, String(wanted)) ??
    templates.find((t) => {
      const n = t.name.toLowerCase();
      if (due === "Push") return /push|chest|tricep/.test(n);
      if (due === "Pull") return /pull|back|bicep/.test(n);
      if (due === "Legs") return /leg|squat|quad|glute/.test(n);
      if (due === "Upper") return /upper|shoulder/.test(n);
      if (due === "Cardio") return /cardio/.test(n);
      return false;
    }) ??
    null
  );
}
