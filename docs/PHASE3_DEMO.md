# Phase 3 demo — observation guide

**Status:** Phase 3 complete (rotations = Phase 4).  
**Prep:** `npm run demo:prep` then `npm run dev` → open **http://localhost:3000/demo**

Use this before committing. Tomorrow’s feedback can reference step numbers.

---

## One-time prep

```bash
cd /Users/jayneelpatel/Downloads/workout-app
npm run db:up
npm run db:migrate
npm run demo:prep    # onboarding estimates + planned session for tomorrow
npm run dev
```

Open: [http://localhost:3000/demo](http://localhost:3000/demo)

---

## Click path (≈ 10 minutes)

| Step | Where | What to notice |
|---|---|---|
| 1 | `/demo` | Live counts: templates, suggested day, open sessions, onboarding |
| 2 | `/session` | **Suggested today** from recent PPL gaps; planned row for tomorrow |
| 3 | Start / plan on suggested template | `/session/setup` — change a setup (e.g. incline), **Start now** |
| 4 | Live runner | Lighter day · Plan reps −/+ · This move −/+ · Weight/reps steppers · Log set → next adapts · Complete / Skip |
| 5 | `/templates` | History-seeded names (Chest, Triceps…). Open one → Edit / Archive |
| 6 | `/onboarding` | Preview starting loads; Save refreshes estimates (won’t duplicate your templates) |
| 7 | `/analytics` | Soft floor: Since 2025 default, **All history** available |

---

## What Phase 3 includes

- Templates (create / edit / archive / seed from history / seed from onboarding)
- Session hub, setup (variant picks), planned + skip, live runner
- First-set from history → onboarding estimate fallback
- Adaptive later sets + feel controls (−/+ / lighter day)
- Per-profile titles (your muscle-list vs others’ PPL)

## Explicitly not Phase 3

- Formal training rotations / kanban board → **Phase 4**
- Nutrition / TDEE → Phase 6
- Auth multi-user → later (schema ready; UI still seed-user)

---

## After you observe

Commit when ready (you said you’d handle the commit). Tomorrow: feedback on Phase 3 changes only — note step # + what felt wrong.
