# Progress handoff

**Updated:** 2026-12-08 (late — first UX remediation cook pass)  
**Phase:** 3 features shipped · **UX remediation started** · still not product-accepted · no Phase 4 yet  
**Local DB:** Docker Postgres `localhost:5433` · seed user `00000000-0000-4000-8000-000000000001`

**Critical:** Read [`docs/UX_FEEDBACK.md`](UX_FEEDBACK.md) before adding features.  
User observation: app feels unusable, complicated, ugly, unintuitive; import/onboarding poor; internals leak into UI; not iPhone-friendly.

**Dev server:** may be running on `:3000` during cook; stop when done observing.

---

## Next (priority order)

1. Keep iterating UX until it feels usable on phone (density, copy, trust)
2. Further shorten onboarding; deepen import trust
3. Session runner polish (floor use)
4. Only then Phase 4 rotations

---

## Phase 3 (feature scope — built, UX TBD)

Templates · session hub/setup/runner · suggestions · onboarding estimates · demo tour exist, but **do not treat as product-ready UI**.

Guide (engineering): [`docs/PHASE3_DEMO.md`](PHASE3_DEMO.md)

---

## Resume

```bash
cd /Users/jayneelpatel/Downloads/workout-app
npm run db:up && npm run db:migrate
npm run dev
```

**Sanity:** `npm run typecheck && npm test`  
**Commit:** user handles commit when ready.
