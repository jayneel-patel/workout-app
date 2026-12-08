# Import Validation Strategy

Goal: **prove, with evidence you can inspect, that every workout, exercise, set, date, weight and repetition in the database
matches your original notes** — before any analytics read the data. Historical accuracy outranks convenience: when a
check fails, the import stops; we do not "round off" or accept an approximate match.

Status: strategy + **baseline measured today** (parser v0.1.0 on your 9 files). Tooling is built during Phase 1 as listed in § 9.

---

## 1. Principles

1. **Source of truth = the original file bytes.** (SHA-256 stored per batch; every line stored verbatim in `raw_import_lines`.)
2. **Independent verification.** The numbers being checked are never produced by the same code being checked. A separate
   *census* module (own tokenizer, no imports from the importer) re-counts the files. Agreement of two independent
   methods is the evidence; a single method agreeing with itself is not.
3. **Exact equality, not tolerances.** Counts and values must match exactly. Any difference must be either fixed or
   *explained by a recorded decision* (a row in `import_review_decisions`); an unexplained difference blocks.
4. **Verify at every hand-off:** file → lines → parsed model → preview (after your edits) → database → re-rendered text.
5. **Nothing silently excluded.** Lines you exclude, sessions you mark as duplicates, and values you edit are all in the
   ledger (§ 5), and the totals must reconcile *including* those entries.
6. **Evidence is stored** (`validation_runs`, `validation_checks`, `validation_signoffs`) so a later parser change or edit cannot
   erase proof that a given import was verified.
7. **Analytics gate:** Phase 2 reads only batches whose `validation_status = 'signed_off'`.

## 2. What is compared with what

| Hand-off | Left side (expected) | Right side (actual) |
|---|---|---|
| File → lines | original file bytes (hash) | bytes rebuilt from `raw_import_lines` |
| Lines → parsed model | independent census of the file | parser output (`parsed_snapshot`) |
| Parsed model → preview | parser snapshot | preview state = snapshot + decision ledger |
| Preview → database | preview state | rows read back from the DB |
| Database → source | original text (normalised) | DB rows re-rendered to canonical text (round-trip) |

## 3. Canonical normalised text (used for fingerprints and round-trip)

Defined once so both sides apply identical rules. It only normalises **formatting**, never values:
trim; collapse runs of whitespace; lowercase; unify `×`→`x` and smart quotes; remove the trailing quote junk `”`; sort nothing (order is preserved);
drop blank lines; drop weekday-only lines; keep every digit, decimal point and word. Date and title lines are excluded from the *body*
fingerprint (the same workout copied into a new sheet matches), but included in the *round-trip* comparison.

---

## 4. Validation stages

**Blocking** = failure prevents the next step. Each check has a code stored in `validation_checks`.

### V0 — File integrity  *(blocks parse results being trusted)*
| Check | Rule |
|---|---|
| `V0.sha256` | SHA-256 of the uploaded file equals `import_batches.file_sha256`. |
| `V0.rebuild` | Concatenating `raw_import_lines.raw_text + line_ending` in `line_no` order reproduces the original bytes exactly (SHA-256 equal), including blank lines, BOM, emoji. |
| `V0.line_count` | `line_count` = number of rows in `raw_import_lines`; `line_no` is 1..N with no gaps or duplicates. |
| `V0.reupload` | Same hash as an existing non-rolled-back batch → warn and block unless you explicitly choose to re-import. |

### V1 — Line accounting  *(blocks preview)*
| Check | Rule |
|---|---|
| `V1.every_line_classified` | Every line has exactly one `line_class`. No unclassified lines. |
| `V1.records_tile_file` | `raw_import_records` ranges cover lines 1..N with no gap/overlap; each line belongs to exactly one record. |
| `V1.data_lines_disposed` | At commit: every `date/exercise_name/set/cardio/qualifier/unparsed/title/location` line has a `disposition` other than `held_for_review`. |
| `V1.class_sums` | Σ per-class counts = non-blank line count (already enforced by a test over your real files). |

### V2 — Independent census vs parser  *(blocks preview)*
Per file and in total, the census (separate code) and the parser must agree. Census rules are deliberately simple regexes:

| Metric | Census definition (independent) | Parser value compared |
|---|---|---|
| M1 date lines (= sessions) | lines matching `Month d[st/nd/rd/th][, yyyy]` (a line with two dates counts once) | `sessions` |
| M2 non-blank lines | lines with non-whitespace | `lineAccounting.nonBlankLines` |
| M3 set-like lines | lines starting with a digit or `Body` | `set lines + unparsed + cardio lines starting with a digit + ladder-name lines` |
| M4 exercise-name lines | non-blank lines that are not date/weekday/title/location/set-like/cardio/qualifier | `exercise blocks` (excluding implicit ones) |
| M5 set rows | M3 − cardio digit lines − unparsed − ladder names − *expanded shorthand lines* + *rows from expansion* | `workout_sets` set count |
| M6 segments | for each set line: 1 + number of `/` or `->` separators + number of extra `x N`/`+ N` terms | total segments |
| M7 cardio lines | lines containing `<n> incline|speed|mph|miles` or treadmill with digits | cardio source lines |
| M8 unparsed lines | — (parser only; each one listed verbatim for you) | list must equal your approved exception list |

### V3 — Value conservation  *(blocks preview)*
Counts can match while values are wrong, so values are checked two ways, line by line:
1. **No invented values (forward):** every `weight_logged`, `reps`, `duration` in a parsed segment appears as a number token in
   the raw line. *(Already a test over all ~17,000 of your parsed sets: passes.)*
2. **No lost values (reverse):** every numeric token in a raw set line must be accounted for by at least one of: a segment
   `weight_logged`/`reps`/`duration`, an `annotations`/`notes` entry (verbatim), or an explicit shorthand-expansion count.
   An unaccounted token fails the line. This catches a parser silently dropping `+ 2` or a third number.
3. **Per-line numeric multiset:** the multiset of numeric tokens in the raw line equals the multiset reconstructed from the
   parsed fields plus annotations plus expansion metadata (exceptions: `inherited weight` on `67.5 x 10 / 5` and `mm:ss` → seconds, both
   whitelisted by code).
4. **Per-file checksums** (independent of the parser): Σ over set-like lines of (sum of all numeric tokens) and the count of each distinct weight
   and each distinct rep value. These histograms must match census ↔ parsed ↔ database. A single changed digit changes a histogram.

### V4 — Dates  *(blocks preview for any session without an approved date)*
| Check | Rule |
|---|---|
| `V4.date_count` | Census date lines = parsed sessions = workouts to be created (± recorded exclusions/duplicates). |
| `V4.date_independent` | Census month+day equals parser month+day for every session. |
| `V4.year_inference_audit` | Every file without explicit years lists its **year transitions** (e.g. file 1: first session 2022-05-13; rollover Dec→Jan at the line shown; last 2023-07-20). You confirm each transition once; inference can't be silently wrong. Sessions with inferred years carry `date_certainty='inferred_year'`. |
| `V4.valid_calendar` | Every date is a real calendar date. |
| `V4.weekday_consistency` | Where a weekday is written, it matches the date. Mismatches are listed (baseline: 1 — Oct 16 2024 "Thursday"). For files 1–2 (no weekdays) this check is not available, so their years rely on the transition audit above. |
| `V4.chronology` | Dates are non-decreasing within a file; exceptions listed with weekday-consistent suggestions (baseline: 2 out-of-order — Apr 30 2026 line 1712 and Jul 6 2026 line 898, both flagged, not changed). |
| `V4.duplicate_dates` | Same date more than once (within or across files) → V7. |
| `V4.range` | First/last date per file equals the file header range you wrote ("May 2023 to May 2024"). Differences are listed. |

### V5 — Preview ledger  *(blocks commit)*
After your review, **expected = parser snapshot + ledger**. For every edit the ledger records what changed, so the reconciliation is
```
sessions_to_commit  = parsed_sessions − exact_duplicates_superseded − excluded_sessions
set_rows_to_commit  = parsed_set_rows − set_rows_in_excluded_lines  (+/− rows added/removed by recorded splits/merges)
```
and every edited value is listed (`before → after`, reason). A change with no ledger entry fails (`V5.unexplained_change`).

### V6 — Database read-back  *(blocks "validated")*
After commit (in the same transaction first, then again from a fresh connection):
| Check | Rule |
|---|---|
| `V6.counts` | DB counts (workouts, workout_exercises, set rows, segments, cardio_entries) per batch **and per source file** equal the ledger-adjusted expected counts from V2/V5. |
| `V6.no_orphans` | No `workout_sets` without a `workout_exercise`, no `workout_exercise` without a `workout`, no `raw_import_line` pointing at a deleted row; FK/constraints verified. |
| `V6.line_links` | Every committed data line links to ≥ 1 produced row; every produced row links to a source line. (Two-way coverage: nothing imported without a source, nothing in the source left behind.) |
| `V6.histograms` | The weight / rep histograms and numeric-sum checksum per file, computed **from the DB**, equal the census values (for rows not edited by a decision; edited rows are compared to their `after_value`). |
| `V6.round_trip` | `v_session_render` rebuilds canonical text for every workout from the **database rows only**; it must equal the normalised source session text. Differences allowed only where a decision exists (e.g. date correction, shorthand expansion). Output lists any session that differs, with a side-by-side diff. This is the strongest end-to-end test of "what I wrote = what is stored". |
| `V6.dates` | `performed_on` equals the approved date for every committed session; `date_certainty` and `original_date_text` populated. |
| `V6.nulls` | No `NULL` was converted to `0`, no empty string substituted: every `reps IS NULL` row maps to a source line with no rep count (e.g. `137.5 x`). |
| `V6.rollback_proof` | Dry-run of rollback in a transaction that is then aborted: counts return to zero for the batch (so rollback is trustworthy). |

### V7 — Overlap & duplicate reconciliation  *(blocks commit)*
Your sheets overlap because you copied part of an old sheet into a new one. Baseline (measured today):

| Overlap | Sessions | Result |
|---|---|---|
| File 1 ↔ File 2, 2023-05-12 → 2023-07-18 | 37 dates | identical content |
| File 1 ↔ File 2, 2023-07-20 | 1 date | **content differs** → side-by-side decision |
| File 6 ↔ File 7, 2026-08-03 → 2026-09-02 | 16 dates | identical content |
| Same date twice inside File 5 (2026-04-30) | 1 | differs, flagged (likely mis-dated copy header) |
| Same date twice inside File 6 (2026-07-06) | 1 | differs, flagged (likely mis-dated copy header) |
| `datasheet-3` line 757: "August 7, August 8" | 1 | one block, two dates → your decision |

Rules: identical-content duplicates import **once** (the other copy stays in the RAW layer as `superseded_duplicate`, linked to the kept one);
differing content is never auto-merged — you choose, and both raw versions are retained. Expected committed sessions = **692 − 53 = 639** (then −1 if you
keep only one version of 2023-07-20, giving 638). `V7.expected_total` fails if the database count is anything else.

### V8 — Human spot-check  *(required for sign-off)*
The tool generates a **verification report** (HTML + Markdown, stored under `data-private/`, never committed) with a side-by-side view per sampled session:
left = original lines with line numbers; right = what is in the database, set by set, with differences highlighted.
**Sample (deterministic, seeded, reproducible):**
- 100% of sessions with any warning/error (baseline 79 of 692: 25/10/3/9/14/11/6/1/0 per file),
- 100% of sessions containing unresolved segments until you resolve their rule (baseline 158; most clear once exercise-level rules exist),
- the first and last session of every file and every session at a year transition,
- every session on a duplicate or conflicting date,
- every session with `pain_mention`, `spotter`, `assisted` or `failed` tags (these affect PR/e1RM eligibility),
- a seeded random **10% of the remaining clean sessions** (at least 3 per file),
- plus any session you pick by date.

You mark each as ✔ matches / ✘ mismatch (with a comment). Any ✘ → the batch cannot be signed off; fix and re-validate. A passing sign-off stores the exact sampled session ids.

### V9 — Plausibility scan  *(non-blocking; for your eyes)*
Never alters data. Lists values that are unusual so typos in the *original notes* surface: weight jumps beyond a per-exercise percentile, reps > 50, weights that
vary strongly between adjacent sessions for the same exercise+variant (gym/equipment change vs typo), gaps between sessions, an exercise whose unit is `unresolved`,
a cardio entry whose speed × time disagrees with its distance, sets whose reps are fractional. You mark each *confirmed as written* or *corrected* (correction = a decision, original preserved).

---

## 5. Decision ledger (how edits stay verifiable)

Every correction made in the preview creates one `import_review_decisions` row: **what** (type), **where** (raw record/line), **before → after**, **scope**, **reason**, **when**. Reports always show:

```
Parsed by machine:      N values/rows
Changed by you:         M (listed)
Excluded by you:        K lines (listed, with reasons)
Held / unresolved:      U (listed — not part of analytics)
Committed:              N − K ± edits   (must equal V6 counts)
```

## 6. Baseline measured on 2026-12-04 (parser v0.1.0, 9 files, no database yet)

| File | Dates (census) | Sessions (parser) | Non-blank lines | Set-like lines (census) | Parser set + unparsed + cardio lines | Diff (explained) | Exercise blocks | Set rows | Segments | Cardio |
|---|---|---|---|---|---|---|---|---|---|---|
| datasheet-1 | 233 | 233 | 7,491 | 5,412 | 5,410 | 2 (ladder names `21-7 …`) | 1,603 | 5,470 | 5,824 | 4 |
| datasheet-2 | 168 | 168 | 6,321 | 4,769 | 4,769 | 0 | 1,213 | 4,769 | 5,234 | 0 |
| datasheet-3 | 61 | 61 | 1,417 | 1,006 | 1,006 | 0 | 227 | 1,006 | 1,189 | 0 |
| datasheet-4 | 65 | 65 | 1,444 | 1,016 | 1,007 | 9 (ladder names `10-9-8 …`) | 240 | 1,006 | 1,221 | 1 |
| datasheet-5 | 47 | 47 | 1,831 | 1,381 | 1,381 | 0 | 310 | 1,381 | 1,554 | 13 |
| datasheet-6 | 45 | 45 | 1,754 | 1,323 | 1,323 | 0 | 294 | 1,316 | 1,432 | 3 |
| datasheet-7 | 54 | 54 | 2,128 | 1,597 | 1,597 | 0 | 368 | 1,594 | 1,696 | 2 |
| datasheet-8 | 15 | 15 | 566 | 425 | 425 | 0 | 95 | 418 | 476 | 2 |
| datasheet-9 | 4 | 4 | 134 | 98 | 98 | 0 | 22 | 94 | 103 | 1 |
| **Total** | **692** | **692** | **23,086** | **17,027** | **17,016** | **11 (all explained)** | **4,372** | **17,054** | **18,729** | **26** |

*Census column M3 = lines starting with a digit, or "Body" (counted by plain regex, not parser code); datasheet-6/7/8/9 set rows differ from set-like lines because cardio lines start with digits and a few set rows come from shorthand expansion — see formulas.*

**Reconciliations that already hold today**
- Dates: independent census = parser, in every file (692 = 692).
- Set-like lines: independent census 17,027 = 17,016 + 11 ladder-name lines (`10-9-8 bicep curl`, `21-7 EZ Bar`), which the parser deliberately classifies as exercise names. **Exact after explained exceptions.**
- Set rows: 17,054 = 16,976 set lines − 20 shorthand lines (`10 x (5 sets)`, `10 x 5 (50 Total)` …) + 98 rows produced by those shorthand lines.
- Non-blank-line accounting: every non-blank line in all 9 files is in exactly one class (23,086 of 23,086) — automated test.
- No invented values: every weight/rep in 17,054 parsed sets appears in its source line — automated test.
- Unparsed (held, shown verbatim, **5**): `6 + 25 x 10`, `8,x 10`, `60 - 40 (4 each)`, `60 - 35 (5 each)`, `40 - 60 (5 each) 55 x 3 / 60 x 2` — need your ruling.
- Conflicts/overlaps: see § V7 (53 exact duplicate dates, 3 differing).

**Open exception lists you will review (not errors in the importer, ambiguities in the notes):**
`unresolved_extra` segments 384 · `unresolved_chain` (weight-up chains) 52 · `missing_reps` 27 · weight-modifier words instead of reps 15 · 3 exercise names containing set data (`Seated 15 x 15`) · 1 `total_annotation` line.

## 7. Failure policy

| Situation | Action |
|---|---|
| V0/V1 fail | Batch marked `failed`; nothing is shown as imported. Fix parser/file, re-run from scratch. |
| V2/V3 fail | Parser bug or unsupported notation: the offending lines are listed; parser is fixed and a regression test added (using the minimal line, not your data) before re-running. |
| V4/V7 flags | Need your decision; cannot be auto-resolved. |
| V5/V6 fail | Commit transaction is rolled back automatically (V6 inside the transaction); nothing persists. |
| V8 ✘ | Sign-off blocked; mismatch investigated, fixed, entire batch re-validated (not just the failed session). |
| Any parser or decision change after sign-off | Sign-off is invalidated for affected records; `validation_status` drops to `passed_with_explained_differences` until re-signed. |

## 8. What this can and cannot prove
- **Can prove:** the database contains exactly what your files contain — every line accounted for, every number traceable, counts and dates reconcile independently, and the stored rows re-create your original text.
- **Cannot prove:** that the notes themselves are correct (a typo made at the gym). V9 helps surface those, and you decide; the original is always kept.
- **Interpretation is separate from transcription:** values like "a third number means rest-pause" are *interpretations*. They are stored as unresolved until you decide per exercise, and they never change the transcribed numbers.

## 9. Tooling status

| Item | Status | Purpose |
|---|---|---|
| `src/lib/validation/census.ts` (no importer imports) | built | Independent counts: dates, line classes, set rows, segments, token histogram (V2, V3). |
| `src/lib/validation/reconcile.ts`, `valueConservation.ts` | built | V0–V4 and V7 checks; no lost and no invented numbers per line. |
| `scripts/validate-import.ts` (`npm run validate:import`) | built | Runs V0–V4, V7 on the files (no DB); exit 1 on any failure or baseline difference. `-- --write-baseline` refuses if checks fail. |
| `tests/golden/baseline.json` | built (committed; hashes and counts only) | Any parser or file change that alters counts fails until reviewed and re-frozen deliberately. |
| `src/lib/validation/sampling.ts`, `scripts/verify-sample.ts` (`npm run verify:sample`) | built | V8: seeded, reproducible sample with a side-by-side report in `data-private/verification/` (git-ignored). |
| `scripts/review-server.ts` (`npm run verify:review`) | built | Local review page: mark each sampled session Matches / Doesn't match / Not sure, add comments (autosaved to `data-private/verification/review-seed-<seed>.json`, git-ignored; stale if the source text changes), export mismatches + comments as Markdown. Comments will later be loaded into `import_review_decisions`. |
| `tests/validation/*` | built | Synthetic-fixture unit tests, **mutation tests** (changed weight/reps/date, missing set/session, invented segment, altered bytes must each be caught), sampling determinism, real-data baseline test (skipped when `data-samples/` is absent). |
| `raw_import_lines` / `import_review_decisions` / `validation_*` migrations | done | Evidence storage (see `DATA_DICTIONARY.md`). |
| `v_session_render` + V6 checker | done | `npm run validate:db` — file rebuild, counts, orphans, line links, dates, nulls, histograms, set/label round-trip. |
| Sign-off recording (V8 → `validation_signoffs`) | done | `npm run validate:signoff` persists V6 runs/checks; `-- --sign` writes signoffs + sets batches to `signed_off` (sampled record IDs from `review-seed-*.json`). |

### Findings from the first full run (parser v0.1.0)

- Two checks failed at first and were investigated rather than loosened:
  - A cardio line (`2 hours incline treadmill`) was also the exercise-name line; the check double-counted it. The check now counts each line once.
  - `14 x 8L x 6R / 10 x 6R` (datasheet-8 line 194): the parser dropped the right-side `6R` into a free-text note. It now keeps it as an `unresolved_extra` segment flagged `side_specific_reps`. Per-side reps need your decision.
