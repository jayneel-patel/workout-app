# Development checklist

Legend: [x] done · [~] in progress · [ ] todo · [?] waiting on user

## Phase 0 — Architecture
- [x] Inspect repo (empty), environment (Node 25, pnpm, Docker installed but daemon was off, psql 14)
- [x] Move dev root to `/Users/jayneelpatel/Downloads/workout-app`; git-ignore personal data + secrets
- [x] Inspect real data (9 text files) → documented in `docs/ARCHITECTURE.md`
- [x] Stack, three-layer data model, parsing conventions documented

## Phase 1 — Historical ingestion
- [x] Notes-text parser: dates, weekday, titles, locations, exercises, sets, drop sets, continuations, grips, partials, bodyweight/added weight, cardio, tags
- [x] Line-accounting + no-fabrication invariants (tests over real data)
- [x] Dry-run report CLI (`npm run import:analyze`) — no DB writes
- [x] Chronology / duplicate-date / weekday checks with suggestions (never auto-applied)
- [x] Data dictionary (`docs/DATA_DICTIONARY.md`) and import validation strategy (`docs/IMPORT_VALIDATION.md`) written; baseline counts measured
- [?] User review/approval of the dictionary and validation strategy (incl. § 7 assumptions in the dictionary)
- [x] Validation tooling built: census, `validate:import` (171 checks pass on real data), golden baseline, mutation tests, V8 sampling (`verify:sample`)
- [x] Per-hand reps (`14 x 8L x 6R`) resolved with `side` field
- [x] Review page with per-session match/mismatch/comment (`npm run verify:review`)
- [x] Spot-check decisions resolved by interpretation (0 needsDecision; parser notes-0.2.0)
- [x] Formal sign-off record (`npm run validate:signoff -- --sign` → `validation_runs`/`checks`/`signoffs`; batches `signed_off`)
- [x] `10 x N` (dips) = reps + grip letter
- [x] Date/chronology/conflict/unparsed decisions resolved by interpretation (see ARCHITECTURE decisions log)
- [x] Exercise normaliser + alias groups (propose/resolve/judge; most-used name; equipment rules)
- [x] Equipment variants / gyms model (`catalog:apply` → gyms + exercise_variants linked)
- [x] Docker Postgres + migrations (`docker compose`, port 5433; `npm run db:migrate` / `db:smoke`)
- [x] Raw layer persistence (`import_batches`, `raw_import_records`, `raw_import_lines`)
- [x] Cross-file duplicate detection against DB (file hash + session fingerprint)
- [x] Commit service (transactional) + rollback batch — multi-user ready via `user_id`
- [x] Commit all personal datasheets for seed user (637 workouts after Dec 7 2026 session; overlaps excluded by fingerprint)
- [x] V6 DB read-back / round-trip validation (`npm run validate:db` — 76 checks)
- [x] Next.js app shell (home, import batches, workouts list/detail, exercises + merge proposals)
- [x] Import preview/review UI + upload flow in the app (`/import/preview` + `/api/import/*`)
- [x] Exercise database UI (proposals + top exercises with aliases/variants; merge still via CLI)
- [x] README + free hosting plan (`docs/HOSTING.md`: Vercel + Supabase)
- [x] Backburner ideas parked (`docs/ROADMAP_BACKBURNER.md`) — TDEE/macros/calendar, MFP/Health, kanban first-set autofill


## Phase 2 — Strength analytics
- [x] Resolve weight units + strength eligibility (`analytics:rebuild` backfill; `v_effective_segments` signed-off only)
- [x] e1RM (Epley, labelled estimate), like-for-like PRs, round-weight + rep milestones
- [x] Plateau detection (42d / 3+ sessions since last weight or e1RM PR)
- [x] `progress_milestones` table + rebuild CLI
- [x] Analytics UI + Recharts progress (`/analytics`, exercise detail)
- [x] Date-range filters (`?range=90d|180d|365d` or `from`/`to`) on analytics + exercise pages
- [x] Volume / frequency dashboards (weekly volume chart + top exercises by volume)
- [x] All-variants labelled compare view (`?allVariants=1` — not like-for-like)
- [x] Muscle-group classification from workout titles + exercise names (`catalog:classify-muscles`)
- [x] Muscle filters on analytics; charts/PRs **default** floor **2025-01-01** (pre-2025 kept; soft opt-in via All history / custom from)
- [x] Date-keyed workout URLs (`/workouts/YYYY-MM-DD`) + exercise slugs
- [x] Base movement + setup attributes (`catalog:regroup`: implement/angle/attachment on variants; graph filters)
- [x] Manual create-workout path with variant picker / new-setup upsert (`/workouts/new`, `POST /api/workouts`)
- [x] Analytics revamp: movement-level featured charts, browse list, exercise summary + recent sessions, chart metric toggle, grip filter
- [x] Curl techniques as **Curl variants** (hammer/preacher/bayesian/…); **Leg Curl** = hamstrings, separate; **Upright Row** → Row · Upright
- [x] Variant edit UI (`/exercises/[slug]/variants`, `PATCH .../variants/[id]`)
- [x] ~29 active exercises post-regroup (validated as reasonable); handoff in `docs/PROGRESS.md`
- [x] Badge pre-2025-only rows on `/exercises`
- [x] Soft analytics floor (All history + unconstrained custom from); archive Isometric Leg Hold

## Phase 3 — Live / planned sessions
- [x] Migration `010`: templates + template exercises; `planned`/`skipped` status; `template` source; `workouts.template_id`
- [x] Template CRUD UI (`/templates`, `/templates/new`, `/templates/[id]`) + APIs
- [x] Session hub + runner (`/session`, `/session/[id]`): start from template, log sets, complete
- [x] First-set suggestions from recent like-for-like (fallback any setup)
- [x] Variant/setup picker on template create; API supports `variantOverrides` at start
- [x] Future-dated `planned` workouts + skip flow (hub + runner)
- [x] Adaptive later-set suggestions + lighter-day toggle (crush/miss/fatigue + auto-detect light day)
- [x] Session runner −/+ steppers for set reps/weight + plan/move rep bias vs generated split
- [x] Per-profile session titles: muscle_list (seed) vs ppl (others); infer from muscles/exercises
- [x] Seed templates from history (`templates:seed` / UI button) using profile title style
- [x] Variant override UI at session start (`/session/setup`)
- [x] New-user onboarding wizard + starting-load estimates (fallback when no history)
- [x] Auto-seed beginner templates after onboarding (equipment-aware PPL / muscle-list)
- [x] Session hub “Suggested today” from recent PPL gaps
- [x] Template edit UI + PATCH API
- [x] Template archive from UI
- [x] Phase 3 demo tour (`/demo` + `npm run demo:prep` + `docs/PHASE3_DEMO.md`)
- [x] Phase 3 **feature** scope complete (2026-12-08)
- [!] **UX rejected in observation** — see `docs/UX_FEEDBACK.md` (unusable / ugly / unintuitive / not mobile)

## UX remediation (before Phase 4)
- [~] Visual / formatting overhaul; stop looking “forced” — first pass (flatter lists, clearer hierarchy); still not product-polished
- [x] Remove API endpoints / CLI / internals from user-facing UI (main product screens)
- [~] Simplify information architecture and primary flows (Train/Plans/Progress/History + More)
- [~] Onboarding rewrite (progress bar + plainer copy; still 5 steps)
- [~] Import flow cleanup (Preview → Save; no parser/CLI leak)
- [~] iPhone / mobile-friendly layouts (bottom tabs, safe-area, larger taps on runner)
- [ ] Continue collecting unnamed UX issues into `UX_FEEDBACK.md`

## Phase 4 — Rotations / “what today” board
- [x] Formal `training_rotations` / steps (`014_phase4_rotations.sql`)
- [x] Week board with pull into a day plan (`/rotation`, Train “From your split”)
- [x] Setup variety when a plan has used more than one setup

## Phase 5 — Feedback, goals, progression
- [x] Workout and exercise feedback
- [x] Fitness goals
- [x] Progression using `default_increment`

## Phase 6 — Nutrition and integrations
- [x] Daily metrics, body measurements, meals
- [x] TDEE / calorie targets
- [x] One-time food setup from a goal, with optional edits to the numbers it fills in
- [x] MyFitnessPal CSV import
- [x] Apple Health import

## Accounts
- [x] Login, profiles, and per-user data so other people can use the app
- Sign up with a username or an email, then add the other one later. Sign in with either. Phone waits until a number can be verified.
- The owner username or email claims the saved history and becomes admin. Set `OWNER_USERNAME` or `OWNER_EMAIL` before that first owner signup.
- Recovery codes reset a password. Admin can lock a member account or issue a reset code. Admin does not open another person’s workouts or food.
- Apply `018_accounts.sql` and `019_account_identities.sql` locally and on production before deploying this build.
