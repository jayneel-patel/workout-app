# Progress handoff

**Updated:** 2026-12-08 (night — UX feedback logged; demo closed)  
**Phase:** 3 features shipped · **UX not accepted** · fix usability before Phase 4  
**Local DB:** Docker Postgres `localhost:5433` · seed user `00000000-0000-4000-8000-000000000001`

**Critical:** Read [`docs/UX_FEEDBACK.md`](UX_FEEDBACK.md) before adding features.  
User observation: app feels unusable, complicated, ugly, unintuitive; import/onboarding poor; internals leak into UI; not iPhone-friendly.

**Dev server:** stopped after feedback.

---

## Next (priority order)

1. UX remediation pass (layout, copy, hide API/CLI, simplify flows) — see `UX_FEEDBACK.md`
2. Mobile / iPhone-friendly session + nav
3. Onboarding rewrite
4. Import UX cleanup
5. Only then Phase 4 rotations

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
