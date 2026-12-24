# Workout app

Personal fitness analytics and adaptive workout platform.

**Audience:** you + close friends.  
**Host (free):** Vercel (app) + Supabase (Postgres). Local Docker for development. See [`docs/HOSTING.md`](docs/HOSTING.md).

**Status:** Phase 1–3 features built · **UX not accepted** (see [`docs/UX_FEEDBACK.md`](docs/UX_FEEDBACK.md)) · usability pass before Phase 4.  
**Resume:** [`docs/PROGRESS.md`](docs/PROGRESS.md) · checklist [`docs/CHECKLIST.md`](docs/CHECKLIST.md).

## Prerequisites

- Node 25+
- Docker Desktop (local Postgres)

## Setup

```bash
cp .env.example .env
npm install
npm run db:up        # Postgres on localhost:5433
npm run db:migrate
npm run db:smoke
npm run dev          # http://localhost:3000
```

## Useful scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Next.js app (reads local DB) |
| `npm test` | Parser + validation + import tests |
| `npm run validate:import` | V0–V4/V7 on `data-samples/` |
| `npm run validate:db` | V6 read-back: DB rebuild/counts/round-trip vs notes |
| `npm run validate:signoff` | Persist V6 to DB; add `-- --sign` to write `validation_signoffs` |
| `npm run exercises:propose` | Suggest exercise merges (no writes) |
| `npm run exercises:merge` | Apply an approved merge (`--keep` / `--merge`) |
| `npm run exercises:resolve` | Auto-apply safe merges (same word-bag + clear typos; most-used name wins) |
| `npm run catalog:apply` | Upsert gyms from `location_raw` + variants from MAG/qualifiers; link rows |
| `npm run catalog:classify-muscles` | Set workout title muscles + exercise primary groups from titles/names |
| `npm run catalog:regroup` | Collapse to base movements; put implement/angle/attachment on variants |
| `npm run analytics:rebuild` | Backfill weight units + rebuild `progress_milestones` (PRs / e1RM / round weights) |

**App routes worth knowing:** `/demo` · `/onboarding` · `/session` · `/session/setup` · `/templates` · `/analytics` · `/workouts/new`

| Demo | |
|---|---|
| `npm run demo:prep` | Seed onboarding estimates + plan tomorrow’s session |
| http://localhost:3000/demo | Phase 3 observation tour |
| `npm run db:commit-notes` | Commit notes files for a user (`--user-id`, `--dry-run`) |
| `npm run db:rollback-batch` | Roll back one import batch |
| `npm run db:reset` | Wipe local DB volume, migrate, smoke |

## Data layout

- `data-samples/` — personal notes (git-ignored)
- `data-private/` — local reports (git-ignored)
- `docs/` — architecture, dictionary, validation, hosting, backburner
- `db/migrations/` — Postgres schema (local + Supabase)
- `src/app/` — Next.js UI

## Deploy later (when ready)

1. Free Supabase project → pooler `DATABASE_URL`
2. Set `OWNER_USERNAME` or `OWNER_EMAIL`, then migrate + load data once
3. Vercel project → set `DATABASE_URL` and the owner login → deploy
4. Sign up with the owner username or email to keep the saved history. Other accounts start empty.

No separate backend host needed for Phase 1–3.
