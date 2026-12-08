# Backburner features (not Phase 1)

Captured Dec 7 2026. Do **not** implement until the matching phase. Keep history/import accurate first.

## Product direction (confirmed)

- Past gym data is **per user profile only** (private).
- The same import/commit pipeline must work for **any onboarded user**, not only the original Notes dumps.
- Multi-user later = auth + empty profiles + optional personal imports — not shared workout feeds by default.

## Ideas parked for later phases

### Nutrition / energy (≈ Phase 6)
- Fluctuating **TDEE calculator**
- Daily calorie intake target from TDEE
- Macro adjustment based on that day’s workout
- Calendar “daily calorie” forecast for planning
- Scheduled refeed / cheat days
- Integrations: **MyFitnessPal**, Apple Health / Health app

### Live session UX (≈ Phase 3–5)
- Kanban-style board: pull a workout into “daily workout”
- Auto-populate / adjust later sets from the first set’s weight × reps (prediction / autofill)
- “What should I do today?” driven by rotation + recent performance

## Rules while these stay parked

1. Do not add nutrition tables or TDEE logic until Phase 6.
2. Do not build recommendation/autofill algorithms until Phase 1 data is committed and signed off.
3. Import adapters stay pluggable (`notes_text` now; `myfitnesspal_csv` / `apple_health_xml` later) so other users can onboard with their own history formats.
