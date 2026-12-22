# Progress handoff

**Updated:** 2026-12-21  
**Phase:** 4 rotations started locally · accounts still later  
**Local DB:** Docker Postgres `localhost:5433` · seed user `00000000-0000-4000-8000-000000000001`

**Local migrate:** `014_phase4_rotations.sql` applied on Docker only. Production still needs `npm run db:migrate` against the Supabase URL before this build is deployed.

**Dev server:** may be running on `:3000`.

---

## Next (priority order)

1. Use the split board in the gym and note anything that feels off
2. Phase 5 feedback, goals, and progression
3. Phase 6 nutrition, TDEE, and health imports
4. Accounts, profiles, and login so other people can keep their own data

---

## Phase 4

`/rotation` builds a weekly split from history and plans. Train suggests today’s split day. Pulling a plan can rotate setups that were not used last time.

Guide (engineering): [`docs/PHASE3_DEMO.md`](PHASE3_DEMO.md) still covers the live session flow.

---

## Resume

```bash
cd /Users/jayneelpatel/Downloads/workout-app
npm run db:up && npm run db:migrate
npm run dev
```

**Sanity:** `npm run typecheck && npm test`  
**Commit:** user handles commit when ready.
