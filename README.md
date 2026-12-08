# Workout app

Personal fitness analytics and adaptive workout platform (Phase 1: historical notes import).

## Prerequisites

- Node 25+
- Docker Desktop (for local Postgres)

## Setup

```bash
cp .env.example .env
npm install
npm run db:up        # starts Postgres on localhost:5433
npm run db:migrate   # applies db/migrations/*
npm run db:smoke     # verifies tables, views, seed user
```

`DATABASE_URL` defaults to port **5433** so it does not collide with a host Postgres on 5432.

## Useful scripts

| Script | Purpose |
|---|---|
| `npm test` | Parser + validation tests |
| `npm run validate:import` | V0–V4/V7 reconciliation on `data-samples/` |
| `npm run verify:review` | Local spot-check review UI |
| `npm run db:up` / `db:down` | Start/stop Postgres |
| `npm run db:migrate` | Apply SQL migrations |
| `npm run db:smoke` | Connection + schema check |
| `npm run db:commit-notes` | Commit `data-samples/datasheet-*.txt` for a user (`--user-id`, `--dry-run`, `--file`) |
| `npm run db:rollback-batch` | Roll back one import batch (keeps raw lines) |
| `npm run db:reset` | Wipe volume, recreate, migrate, smoke |

## Data layout

- `data-samples/` — personal notes exports (git-ignored)
- `data-private/` — local reports (git-ignored)
- `docs/` — architecture, data dictionary, validation strategy, checklist, backburner roadmap
- `db/migrations/` — Phase 1 Postgres schema

## Import (any user)

```bash
# Dry-run (no writes)
npm run db:commit-notes -- --dry-run

# Commit all datasheets for the local seed user
npm run db:commit-notes

# Commit for another onboarded user
npm run db:commit-notes -- --user-id <uuid>

# Roll back if needed
npm run db:rollback-batch -- <batch-uuid>
```

Same pipeline for every profile: parse → raw lines/records → observed workouts/sets under that `user_id`.

## Next (Phase 1)

Commit real datasheets, V6 DB round-trip validation, then exercise alias review UI.
