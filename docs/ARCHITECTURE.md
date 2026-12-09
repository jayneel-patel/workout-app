# Architecture & Decision Log

Personal fitness analytics & adaptive workout platform. Single user today; schema is multi-user ready
(`user_id` on every user-owned table).

## Stack (decided)

| Concern | Choice | Notes |
|---|---|---|
| App | Next.js (App Router) + React + TypeScript + Tailwind | Hosted on **Vercel** (hobby/free) |
| Database | PostgreSQL: **local Docker** now; **Supabase** in production | Same migrations both places; see `docs/HOSTING.md` |
| Backend | Next.js route handlers / server actions | No separate API host unless workers appear later |
| Validation | zod | Added with the DB/API layer |
| Charts | Recharts | Phase 2 |
| Tests | Vitest | Installed; parser has 63 tests |
| Parsing | Pure TypeScript, no dependencies | `src/lib/importers/notes/` |

## Source data reality (discovered Dec 4 2026)

The history is **not** XLSX/CSV. It is 9 plain-text exports of Notes-app notes (`data-samples/datasheet-*.txt`,
git-ignored): ~693 sessions, May 2022 → Dec 2026, ~17k set lines, ~350 distinct exercise spellings.
XLSX/CSV import remains a requirement but is lower priority; the importer is built around a
"source adapter → parsed session model" boundary so it can be added without touching the cleaning pipeline.

## Three data layers (never mixed)

1. **Raw layer** — `import_batches`, `raw_import_records`: exact text of every imported session block
   (file, line range, SHA-256). Append-only. Re-parsing never overwrites it.
2. **Observed layer** — `workouts`, `workout_exercises`, `workout_sets`, `cardio_entries`, `daily_metrics`, `meals`:
   only things that happened. Each row carries provenance (batch, raw record, source line, raw text).
   Unknown values are `NULL`; nothing is interpolated or invented.
3. **Derived layer** — e1RM, PRs, rolling averages, plateau flags, projections: computed from layer 2 and
   always labelled as estimates. Recomputable after any correction.

## Parsing conventions confirmed by the user

| Notation | Meaning | Stored as |
|---|---|---|
| `47.5 x 2 / 35 x 10` | drop set | one set, 2 segments, `set_type=drop` |
| `45 x 8 N -> 45 x 10 H` | same set, grip switch, same weight | continuation segment with grip |
| `67.5 x 10 / 5` | rest, then 5 more reps at same weight, same set | continuation segment |
| `90 x 10 x 5p` | 5 partial reps after 10 | partial segment |
| `60 x 12 x 2`, `90 x 10 x 5` | **varies by exercise** (rest-pause round or partials) | `unresolved_extra`; excluded from totals until the user decides per exercise |
| `N` / `H` | normal / hammer curl grip | `grip` on segment |
| `Body x 10`, `10 x Body`, `10 x underhand` | bodyweight reps (dips, pull-ups) | `weight_kind=bodyweight` |
| `5 (45)`, `10 (10lb)` | reps with that much **added** weight | `weight_kind=added` |
| `(Assisted)` | user helped with the other hand on a single-arm/isolated movement | tag `assisted` (not assistance weight); not a clean rep |
| Dumbbell numbers | per hand | resolved by equipment profile |
| Low cable numbers (6, 12, …) | stack plate/pin numbers, not lb | resolved by equipment profile; never mixed with lb |
| Warm-ups | **never inferred**; no auto-tagging | all sets `working` unless explicit tag |
| Weekday written in notes | informational only; gym days shift | stored, never used to infer the workout |

Tags kept verbatim + normalised (`spotter`, `slow`, `paused`, `both_arms`, `single_arm`, `assisted`, `partial`, `pain_mention` …).
Spotter/assisted/failed/partial reps are excluded from PR and e1RM calculations by default.

## Hard rules enforced in code and tests

- Every non-blank source line is accounted for (header/date/weekday/location/title/exercise/set/cardio/qualifier/unparsed). Test fails otherwise.
- Every numeric weight/rep in a parsed set must be traceable to the raw line (test runs over all real data).
- Missing reps/weights stay `null` and raise a warning; lines that cannot be interpreted are kept verbatim as `unparsedLines`.
- Years missing from sheets 1–3 are **inferred** (month rollover from the file header) and flagged `year_inferred`.
- Date problems are flagged, with weekday-consistent suggestions, but **never auto-corrected**.

## Exercise standardisation (design, Phase 1 step 2)

- `exercises` (permanent UUID) + `exercise_aliases` (normalised historical spelling → exercise).
- Same movement, different names ("Chest Fly Machine" = "Pec Deck" = "Machine Chest Fly") resolve to one exercise via aliases the user approves; no fuzzy auto-merge.
- **Equipment variants & gyms**: weights differ between gyms/machines (MAG Short vs Wide, Plate-loaded vs stack, `#1`/`#2`/`New`, Home/School gym). One canonical exercise, plus an `equipment_variant` and `gym` tag on each workout exercise. PRs/e1RM default to *like-for-like*; an "all variants" view is labelled not directly comparable. Values are never rescaled.
- Name qualifiers in parentheses are kept: `Cable Rear Delt Fly (8W x 4H)` → base name + qualifier `8W x 4H` (cable setup).

## Database (proposed — see `DATA_DICTIONARY.md` for every field; validation in `IMPORT_VALIDATION.md`)

Phase 1 tables: `users`, `exercises`, `exercise_aliases`, `equipment_variants`, `gyms`,
`import_batches`, `raw_import_records`, `workouts`, `workout_exercises`, `workout_sets` (one row per **segment**:
`set_number`, `segment_index`, `segment_kind`, `set_type`, `weight`, `weight_kind`, `reps`, `duration_seconds`, `grip`, `tags[]`, `raw_set_text`),
`cardio_entries`, `import_review_decisions` (every manual correction, with before/after).
Later phases: templates, rotations, feedback, goals, milestones, daily_metrics, meals.

## Source adapters planned

1. Notes text (done: parser + dry-run). 2. XLSX/CSV (exceljs/papaparse). 3. MyFitnessPal CSV export (Phase 6). 4. Apple Health `export.xml` (streaming parse, Phase 6).

## Decisions log (Phase 1)

- **2026-12-04 — Pre-2025 outlier rule (user decision).** A set dated before 2025 is excluded from the cleaned data when it has a segment shape or issue that never occurs in 2025+ logs (`src/lib/validation/outliers.ts`, rule `PRE2025_SHAPE_OUTLIER`). Excluded sets are not deleted: the verbatim text stays in the raw layer and is listed in `data-private/verification/exclusions-pre2025.json`. Partials, drop sets and same-weight `/` continuations are never excluded (confirmed conventions). Annotation-only words ("no spotter", "failed") never cause exclusion. Current result: 6 sets, all from datasheet-1 (2022).
- **2026-12-04 — Spot-check scope.** Reduced from 428 to 128 sessions: all 2025+ sessions with a parser warning or unresolved segment, decision-type flags at any date (conflicts, year transitions, unparsed lines), first and last per file, 10% random 2025+ (min 3 per file), 3 random pre-2025 per file. Exact duplicates are not re-sampled (identical text, verified by V7).
- **2026-12-04 — Per-hand reps (user explanation of datasheet-8 line 194, dated 2026-11-12).** `14 x 8L x 6R / 10 x 6R` = left 14 x 8, right 14 x 6 at the same weight (continuation, other hand), then right 10 x 6 (drop). Stored as a `side` on each segment; not counted as unresolved. Weight stays as written (14, stack index). The user's example of 14 × 10 = 140 lb was just an example and is **not** a conversion rule; the weight is stored as written. Golden baseline re-frozen: the only change is one segment moving from unresolved_extra to continuation (unresolved 385 → 384).

- **2026-12-04 — Spot-check decisions resolved by interpretation (user: discard or interpret).** Parser bumped to `notes-0.2.0`.
  - Extra `x N` (non-partial) → continuation (rest-pause / second bout).
  - `+ N` → continuation (forced/extra reps).
  - Ascending `/` or `->` chains → continuation (pyramid / up-set).
  - `A - B (N each)` → A×N then B×N (drop if B<A).
  - `8,x 10` → typo fix to `8 x 10`.
  - Dips/pull-ups: reps-first (`4 x 90` = 4 reps with 90 added).
  - Copied headers: datasheet-5:1712 → 2026-05-14; datasheet-6:898 → 2026-07-13.
  - `August 7, August 8` → assigned August 7; August 8 kept as additional.
  - Oct 16 2024 weekday mismatch → kept the written date.
  - Year transitions Dec→Jan accepted.
  - 2023-07-20 conflict → keep datasheet-2; exclude datasheet-1 copy.
  - `6 + 25 x 10` → 6×45 lb plates + 25 lb = 295 lb × 10 (user confirmed).
  - Validation: 0 items need decision; golden baseline re-frozen.

- **2026-12-04 — Agent review of the spot-check sample.** Reviewed all sampled sessions. Fixed remaining warning patterns: partner-assisted ladders (`40 x partner (12-11-10)`), abs variations (`25 x knee` / oblique), each-side totals, double-`x` typos, isometric holds (`105 x hold`), incomplete `W x` kept as written (info). Plate-stack form confirmed. Review file fully matches.

- **2026-12-04 — Docker Postgres + Phase 1 migrations.** Local Postgres 16 on port 5433 (`docker compose`). Schema in `db/migrations/` matches `DATA_DICTIONARY.md` (users, raw, observed, decisions, validation, seed user, views).

- **2026-12-07 — Import commit service (multi-user ready).** `src/lib/import/commitNotes.ts` writes raw + observed in one transaction for any `user_id`. Auto-creates per-user exercises/aliases from labels (`source=import`) so other onboarded users can import their own history later. Conflict exclusions and undated sessions stay in raw only. Rollback deletes observed rows, keeps raw, marks batch `rolled_back`. CLI: `npm run db:commit-notes` / `db:rollback-batch`. Future product ideas (TDEE, macros, calorie calendar, MFP/Health, kanban first-set autofill) parked in `docs/ROADMAP_BACKBURNER.md`.

- **2026-12-07 — Free hosting target.** Vercel (Next.js) + Supabase (Postgres, Auth later) for you + close friends. Local Docker remains the default for development. Details in `docs/HOSTING.md`.

- **2026-12-07 — V6 DB read-back.** `npm run validate:db` proves committed batches rebuild to the original file hash, counts match the parser (after exclusions/dup fingerprints), and set/exercise text round-trips into raw session records (76/76 pass on seed data).

- **2026-12-07 — datasheet-9 + today’s session.** Appended Dec 7 2026 (Biceps, Back). Rolled back + re-committed sheet 9; golden baseline re-frozen; V6 green (5 sessions on sheet 9).

- **2026-12-07 — Exercise merge proposals + workout browser.** Token-bag / subset / typo proposals via `exercises:propose` (never auto-merge). Approve with `exercises:merge`. App routes: `/workouts`, `/workouts/[id]`, `/exercises`.

- **2026-12-07 — Bulk alias resolve.** `mergeRules` + `judgment`: pull≠push; machine/plate/smith/incline/decline/rope/MAG stay distinct; bar/flat ≈ normal; abbreviations (Incline Bench → Incline Bench Press) merged by judgment. Most-used name wins. ~199 exercises; leftover “proposals” are real distinct movements.

- **2026-12-07 — Gyms & equipment variants.** `catalog:apply` upserts `gyms` from explicit `location_raw` (Home/School/New/Mark/Drexel seed) and `exercise_variants` from MAG / `#1`/`#2` / cable setups / plate / smith cues; links `workouts.gym_id` and `workout_exercises.variant_id`. App: `/catalog`. Weights never rescaled across variants.

- **2026-12-07 — Formal Phase 1 sign-off.** `validate:signoff -- --sign` persisted V6 (76/76) into `validation_runs`/`validation_checks`, linked 61 V8 sampled `raw_import_records`, wrote `validation_signoffs` (`accepted`) for all 9 committed batches → `validation_status = signed_off`.

- **2026-12-07 — In-app import preview.** `/import/preview` uploads/pastes notes, shows parse + dry-run commit plan, then commits via `/api/import/commit`.

- **2026-12-07 — Phase 2 analytics.** Backfilled `weight_unit` (lb / stack_index from variants) so `v_effective_segments` is usable; PRs/e1RM/milestones/plateaus computed like-for-like (exercise+variant); `progress_milestones` rebuildable via `analytics:rebuild`; charts on `/analytics` (Recharts).

- **2026-12-07 — Analytics depth.** Date-range presets, weekly volume/frequency, top-by-volume list, all-variants labelled view. Workout URLs are `/workouts/YYYY-MM-DD`; exercise analytics use name slugs.

- **2026-12-07 — 2025 analytics floor + muscle classification.** Charts/PRs/volume **default** to `performed_on >= 2025-01-01`. Pre-2025 remains imported; opt in via `range=all` or a custom from-date (soft floor, not hard exclusion). `title_muscle_groups` + `primary_muscle_group` derived from titles/names via `catalog:classify-muscles`.

- **2026-12-07 — Base exercise + setup attributes.** Equipment/angle/attachment spellings collapse into one canonical movement (`Lat Pulldown`, `Bench Press`, …) via `catalog:regroup`. Distinctions stored on `exercise_variants` (`implement`, `angle`, `attachment`, …) so graphs filter “all Lat Pulldown” or “incline dumbbell only”.

- **2026-12-08 — Catalog + Phase 2 revamp.** Technique-distinct curls stay separate exercises; equipment on variants. Manual `/workouts/new` upserts setups. Analytics featured charts are movement-level (setups combined); exercise detail adds summary stats, recent sessions, grip filter, and weight/volume chart toggle.

- **2026-12-08 — Curl/row catalog + variant editing.** Hammer/preacher/bayesian/spider/concentration fold under **Curl** as variant attrs; **Leg Curl** stays separate and maps to **hamstrings** (not biceps). **Upright Row** → **Row** · Upright. Variant editor at `/exercises/[slug]/variants`.

- **2026-12-08 — Soft analytics floor + Phase 3 kickoff.** Default charts stay since-2025; **All history** / custom from unlocks pre-2025. Archived Isometric Leg Hold. Migration `010`: `workout_templates` / `workout_template_exercises`, `workout_status` +`planned`/`skipped`, `workout_source` +`template`, `workouts.template_id`. UI: `/templates`, `/session`, first-set suggestions from recent like-for-like history.

- **2026-12-08 — Phase 3 complete.** Onboarding + starting loads (`011`), beginner + history template seeds, session setup variants, adaptive runner (lighter day, −/+ feel bias), suggested today, template edit/archive, `/demo` + `demo:prep`. Rotations deferred to Phase 4.
