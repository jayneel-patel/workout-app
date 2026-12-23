# Progress handoff

**Updated:** 2026-12-21  
**Phase:** 4–6 built locally · Apple Health and accounts still later  
**Local DB:** Docker Postgres `localhost:5433` · seed user `00000000-0000-4000-8000-000000000001`

**Local migrate:** `014` through `016_phase6_nutrition.sql` applied on Docker only. Production still needs `npm run db:migrate` against the Supabase URL before this build is deployed.

**Dev server:** may be running on `:3000`.

---

## Next (priority order)

1. Use the split board, feedback, goals, and food log in the gym and note anything that feels off
2. Apple Health import
3. Accounts, profiles, and login so other people can keep their own data

---

## Phase 4

`/rotation` builds a weekly split from history and plans. Train shows the week and suggests today’s split day. Pulling a plan can rotate setups that were not used last time.

During a workout draft, a movement with no sets yet can move to the next day’s draft. Plan setup stays unchanged.

---

## Phase 5

After a workout is published, `/session/[id]/feedback` asks how it felt. Goals live at `/goals`. An exercise weight step on its setups page is used only when every working set last time hit the suggested reps. A blank step keeps suggesting the last weight.

---

## Phase 6

`/nutrition` logs morning weight, calories, macros, sleep, steps, meals, and measurements. The calorie target is an estimate. A MyFitnessPal CSV with Date and Calories can fill daily totals. Apple Health import is still open.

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
