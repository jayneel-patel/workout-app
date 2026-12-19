# UX feedback (user observation — 2026-12-08 night)

Captured after the Phase 3 demo walkthrough. **Treat as priority before Phase 4 feature work.**  
Tone: the product feels unusable / forced right now — capability exists under the hood, but the user-facing experience does not match.

---

## Overall verdict

- Nowhere near final product.
- **Super complicated and ugly** trying to do basically anything.
- Lacks intuition; feels **forced** and like it’s presenting itself as more polished than it is.
- So many fixes/improvements needed that it’s hard to name them all — this list is incomplete by design; use it as a backlog seed, not a closed checklist.

---

## Concrete pain (named tonight)

| Area | Feedback |
|---|---|
| **Formatting / visual design** | Crappy formatting; overall look is ugly and hard to use |
| **API / internals leaking** | Endpoints / API call details are literally displayed in the UI — should never be user-facing |
| **Import** | Wonky; not a clean, trustworthy flow |
| **Onboarding** | Trash / not intuitive enough |
| **General IA & flows** | Almost every action feels unintuitive or overcomplicated |
| **Mobile / iPhone** | No concrete compatibility or implementation to make it iPhone-friendly |

---

## Direction for next work (when we resume)

1. **UX overhaul pass** before new Phase 4 features — simplify surfaces, hide internals, fix hierarchy.
2. **Mobile-first / iPhone** layout and touch targets (session runner especially).
3. **Rewrite onboarding** as a short, clear path (fewer steps, plain language, obvious next action).
4. **Import** — rework preview/commit UX so it feels safe and simple.
5. **Strip developer residue** (CLI snippets, raw API paths, seed-user jargon) from product screens.
6. Keep collecting unnamed issues during use — append here with dates.

---

## Status after this note

- Dev server stopped (demo session closed).
- Phase 3 **backend/feature scope** remains as built; **user-facing quality is explicitly not accepted**.
- Do **not** jump to Phase 4 rotations until a UX remediation pass is planned/started.

---

## Remediation progress (2026-12-08 / cook pass)

Started a first UX remediation pass. Not “done” — still not product-quality — but these surfaces were cleaned:

| Area | What changed |
|---|---|
| **IA / nav** | Bottom tab bar (Train / Plans / Progress / History) + More menu; safe-area; phone-width column |
| **Home** | Short “Ready to train?” with clear CTAs; no phase badges |
| **Train / Plans / Progress / History** | Plain titles; Phase 2/3 badges removed; denser list cards; friendlier empty states |
| **Import** | Preview → Save flow; no parser codes / CLI / commit internals in the UI |
| **Onboarding** | Progress bar, larger taps, clearer step questions & CTAs |
| **Session runner** | Simpler copy; bigger Log / Finish buttons; “Finish workout” instead of prescribed jargon |
| **Catalog / workout detail / variants** | npm CLI, mono URLs, raw location/slug lines stripped |

Still rough / open: further onboarding shortening, import trust cues, session density on small phones.

### Date / suggestion bug (2026-12-10)

User: Wed planned as Chest/Triceps but history says Wed=Cardio; Thu should be Shoulders, Back.
Causes: Postgres UTC `current_date` vs ET calendar; suggestions ignored weekday habits (PPL-only).
Fix: weekday-history suggestions + ET “today”; cleared stale Wed planned Chest/Triceps.

### Visual polish cook (2026-12-10)

- Atmospheric page background (teal/slate wash + light grain)
- Shared `.surface` / `.btn-primary` chrome
- Home is brand-first (“Workout” hero) with glass panel + typographic stats
- Train / Plans / History / Import / Onboarding / Progress use the same surface language
- Still responsive: phone bottom tabs, desktop top nav + wider grids

### First live gym session on Vercel (`workout-app-jp.vercel.app`, 2026-12-18)

Overall: **fun, enjoyable, and easy to use** on the gym floor. Issues & ideas captured from live use:

**Bugs / quick cleanups**
- **Removed movements leak into published workouts** (History count `12 exercises · 43 sets` and workout detail both still show skipped/0-set movements).
- **Remove a set** — no delete action on logged sets yet (only PATCH edit exists).
- **Hide usage counts** in the exercise picker (`Curl · 743` → `Curl`).
- **Drop redundant `lb` labels** across runner/history (assume lb by default; machine numbers aren't always true lbs).
- **Drop "total sets logged" / "total volume (lb reps)"** readouts.
- **Edit workout title** during/after a session (e.g. Friday `Chest + Triceps` → `Chest + Arms`).
- **Publish vs Publish · changed** — confusing distinction; consider single **Publish** that auto-tags `modified` when plan changed.

**Session runner features**
- **Weighted "total reps" tracker** per movement (and/or muscle group): scale lighter/heavier sets (e.g. 0.5×, 0.75×, 1.5×, 2× relative to working weight) toward a target like ~40 effective reps (or fall back to raw total reps if needed).
- **Supersets**: add "Create / Add superset" next to "Add set" to group paired movements cleanly.
- **Drag-to-reorder movements** (mobile-friendly touch reordering).
- **"Suggest next movement"** button: looks at movements already done today and recommends the next exercise.

**Smart scaling & performance**
- **Dynamic weight + rep scaling**: step increments scale with starting load (e.g. 5–10 at 210, 1 at 15) and adapt from prior movement history (also reduces need to track gyms); changing weight auto-adjusts suggested reps inversely (heavier → fewer reps, lighter → more reps) and updates live on page.
- **Client/server caching**: fetch prior workout data once and only re-fetch/invalidate on DB-backed writes to cut redundant API calls.

