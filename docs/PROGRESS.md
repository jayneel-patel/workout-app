# Progress handoff

**Updated:** 2026-12-23  
**Phase:** 4–6 built locally · accounts built locally
**Local DB:** Docker Postgres `localhost:5433` · seed user `00000000-0000-4000-8000-000000000001`

**Local migrate:** apply `018_accounts.sql` and `019_account_identities.sql` locally with `npm run db:migrate`, and on production against the Supabase URL, before this build is deployed. Set `OWNER_USERNAME` or `OWNER_EMAIL` in local `.env` and in Vercel before the owner signs up. That first matching signup claims the history already saved and becomes admin. Other accounts start empty.

**Dev server:** may be running on `:3000`.

---

## Next (priority order)

1. Set `OWNER_USERNAME` or `OWNER_EMAIL`, run `npm run db:migrate` for `018` and `019` locally and on production, then deploy accounts.
2. Owner signs up with that username or email to keep the existing history. Friends sign up with their own username or email.

---

## Phase 4

`/rotation` builds a weekly split from history and plans. Train shows the week and suggests today’s split day. Pulling a plan can rotate setups that were not used last time.

During a workout draft, a movement with no sets yet can move to the next day’s draft. Plan setup stays unchanged. A workout can be deleted from its history page or from Train. On a phone, the movement name sits above the setup menu so the full name stays visible. During a workout, plan, or goal, you can add a new attachment under a movement. That attachment stays available for later workouts and shows as its own setup in Progress.

---

## Phase 5

After a workout is published, `/session/[id]/feedback` asks how it felt. Goals live at `/goals`. An exercise weight step on its setups page is used only when every working set last time hit the suggested reps. A blank step keeps suggesting the last weight.

---

## Phase 6

`/nutrition` asks once for body stats and a goal such as weight loss, fat loss, muscle building, or all-around health. Weight loss and the other changing goals also ask for a pace. Calories, protein, fat, and carbs are filled in from that, and those numbers can be edited or returned to automatic. Daily logging stays calories, plus weight when available. Logged days refine expenditure. A goal date appears from the weight trend, or from the calorie target until weigh-ins span about a week. MyFitnessPal CSV and Apple Health `export.xml` can fill days you have not logged yourself. Workout onboarding placeholders are not used as the food baseline.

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
