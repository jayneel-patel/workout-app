# Progress handoff

**Updated:** 2026-12-08 (evening)  
**Phase:** 3 kickoff (templates + live session) · Phase 2 polish done  
**Local DB:** Docker Postgres `localhost:5433` · seed user `00000000-0000-4000-8000-000000000001`

Use this file to resume quickly. Details live in `CHECKLIST.md` and `ARCHITECTURE.md` decisions log.

---

## Where things stand

### Phase 2 polish (done this evening)

1. **Soft analytics floor** — default remains **Since 2025**; pre-2025 is **not** boarded up.
   - UI pill: **All history** (`?range=all`)
   - Custom from-dates before 2025 are allowed
   - Relative presets (90d / 180d / 365d) are no longer clamped up to 2025
2. **Isometric Leg Hold** archived (was the only unclassified noise row).
3. Catalog still ~28 active movements; pre-2025-only lifts (Leg Press, Leg Curl, …) kept for other users / future “All history” views.

### Phase 3 kickoff (done this evening)

1. **Migration `010_phase3_templates_sessions.sql`**
   - Tables: `workout_templates`, `workout_template_exercises`
   - Enums: `workout_status` + `planned` / `skipped`; `workout_source` + `template`
   - `workouts.template_id` FK
2. **Templates UI** — `/templates`, `/templates/new`, `/templates/[id]`
3. **Session hub + runner** — `/session`, `/session/[workoutId]`
   - Start from template → `in_progress` workout with empty blocks
   - Log sets; complete as prescribed / modified
4. **First-set suggestions** — last like-for-like working set (default lookback 2025+); falls back to any setup on that movement. Uses signed-off imports **and** manual/template sessions.

### Still Phase 2 catalog facts

- One **base exercise** + variant attrs (implement / angle / attachment / grip / …)
- Curl techniques → Curl variants; **Leg Curl** separate → hamstrings; Upright → Row · Upright
- Manual create: `/workouts/new`; variant edit: `/exercises/{slug}/variants`

---

## How to resume

```bash
cd /Users/jayneelpatel/Downloads/workout-app
npm run db:up          # if Postgres not running
npm run db:migrate     # ensures 010 applied
npm run dev            # http://localhost:3000
```

**Sanity checks**

```bash
npm run typecheck && npm test   # 137 tests as of this handoff
npm run exercises:propose
```

**Useful UI**

| Path | Purpose |
|---|---|
| `/session` | Active sessions + start from template |
| `/templates` | Template list / create |
| `/analytics` | Default since-2025; **All history** for pre-2025 |
| `/analytics/exercise/bench-press` | Setup filters |
| `/workouts/new` | Manual log (not template runner) |
| `/exercises` | Catalog |

---

## Sensible next steps

1. **Phase 3 deepen**
   - Variant picker on template exercises / session start
   - Autofill later sets from first-set performance (kanban / prediction — backburner)
   - Planned workouts for future dates (`status=planned`) + skip flow
   - Seed a couple of personal templates from recent push/pull splits
2. **Phase 4** — training rotations (`training_rotations` / steps) — see data dictionary
3. **Ops** — commit/push when ready (large uncommitted Phase 2+3 set)

---

## Key files

| Area | Path |
|---|---|
| Soft floor / ranges | `src/lib/analytics/floor.ts`, `range.ts` |
| Templates | `src/lib/templates/templates.ts` |
| Session start / complete | `src/lib/sessions/startSession.ts` |
| First-set suggest | `src/lib/sessions/suggestions.ts` |
| Log live set | `src/lib/sessions/logSet.ts` |
| Migration | `db/migrations/010_phase3_templates_sessions.sql` |

---

## Do not forget

- Analytics **defaults** to ignoring pre-2025; use **All history** when needed — data stays in DB.
- Weights are **never** rescaled across variants (like-for-like only).
- `catalog:regroup` deletes/rebuilds `progress_milestones` in-transaction.
- Next.js in this repo may differ from training data — follow `AGENTS.md` / `node_modules/next/dist/docs/`.
