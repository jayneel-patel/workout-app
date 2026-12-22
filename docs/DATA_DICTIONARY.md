# Data Dictionary

Status: **Phase 1 tables migrated** (`db/migrations/001`–`005`, local Docker Postgres). Phase 1 tables are specified in full. Later-phase tables (§ 4) are drafts and will
be re-confirmed before their phase starts. This is the single reference for what every column means; the SQL
migration will be generated from it, not the other way round.

## 0. Conventions

**Layers** (see `ARCHITECTURE.md`): `RAW` exact source text · `OBS` observed facts · `DEC` human decisions & audit ·
`CAT` catalog/config · `VAL` validation evidence · `DRAFT` later phase.

**Types**: `uuid` (generated), `text`, `int`/`smallint`, `numeric(p,s)` (exact decimal, never float), `date` (calendar day exactly as
logged, no timezone), `timestamptz` (UTC instant), `boolean`, `jsonb`, `text[]`/`int[]`, `enum` (Postgres enum, values in § 5).

**Req**: **Y** = `NOT NULL`. **N** = nullable; `NULL` always means *"not recorded in the source"* — never zero, never a default.
**C** = conditionally required (condition stated).

**Populated by**: `parser` (deterministic text parser), `user` (explicit choice in the review UI or settings), `system` (id, timestamps),
`derived` (computed from other stored columns by a view/function; never edited by hand).

**Global rules**
1. A value that was not written in the source is `NULL`. We never fill a missing weight, rep count, date, set type, RPE, RIR or gym from context, averages, or neighbouring rows.
2. Anything the parser cannot interpret is retained verbatim in the `RAW` layer, flagged, and held for review. It is never dropped and never "best-guessed" into an `OBS` row.
3. Every `OBS` row can be traced to the exact source line(s): `raw_import_line_id` / `raw_import_record_id`, plus the verbatim text (`raw_*_text`) copied beside the parsed values.
4. Corrections never overwrite history silently: each change is recorded in `data_revisions` (old value, new value, reason, who, when) and, during import, in `import_review_decisions`.
5. All ids are permanent `uuid`s. Ids are never reused.
6. `created_at`/`updated_at` are `timestamptz NOT NULL DEFAULT now()` on every table (not repeated per table below unless they carry extra meaning).
7. Every user-owned table has `user_id uuid NOT NULL → users(id)` and an index leading with `user_id`, so multi-user (and Supabase RLS) works later without schema change.

---

## 1. Raw layer (immutable evidence)

### 1.1 `users`  *(CAT)*
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id` | uuid | Y | system | — |
| `auth_user_id` | uuid | N | system (Supabase Auth) | `NULL` until auth is wired (Phase 1 runs single-user locally). Unique when set. |
| `email` | text | N | user | Optional locally; unique (case-insensitive) when present. |
| `display_name` | text | N | user | Shown as "You" if null. |
| `birth_date` | date | N | user | We store the date, not "age" (age is derived and goes stale). Null → age-based features disabled, never estimated. |
| `height_cm` | numeric(5,1) | N | user | Imperial input is converted on entry; original unit preference is in `preferences`. Null → BMI etc. not shown. |
| `preferred_weight_unit` | enum `weight_unit_pref` (`lb`,`kg`) | Y | user | Defaults to `lb` (all history is lb). Display preference only — **stored set weights are never converted**. |
| `timezone` | text (IANA) | Y | user | Defaults to `America/New_York`; used only for *new* timestamps. Historical workout dates are plain `date`s and are never shifted by timezone. |
| `preferences` | jsonb | Y (`{}`) | user | Free-form UI/fitness preferences. |

### 1.2 `import_batches`  *(RAW)* — one row per uploaded file
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id` | uuid | Y | system | — |
| `user_id` | uuid | Y | system | — |
| `source_type` | enum (`notes_text`,`xlsx`,`csv`,`myfitnesspal_csv`,`apple_health_xml`) | Y | system | Chosen by the adapter, not guessed from the extension alone. |
| `file_name` | text | Y | system | Verbatim. |
| `file_sha256` | char(64) | Y | system | Hash of the original bytes. Unique per `user_id` while status ≠ `rolled_back` → re-uploading the same file is blocked/warned. |
| `file_size_bytes` | bigint | Y | system | — |
| `line_count` | int | Y | parser | Total physical lines (blank included). Compared to `raw_import_lines` count (V0). |
| `has_bom` / `newline_style` | boolean / enum (`lf`,`crlf`,`mixed`) | Y | parser | Needed so the file can be rebuilt byte-for-byte; `mixed` is allowed and recorded per-line in `raw_import_lines.line_ending`. |
| `header_text` | text | N | parser | Lines before the first date (e.g. "El Gimnasio #2 / May 2023 to May 2024"). Used for year inference; null if none. |
| `parser_name`, `parser_version` | text, text | Y | system | Every batch records the exact parser that produced it, so results are reproducible. |
| `status` | enum (`uploaded`,`parsed`,`in_review`,`committed`,`failed`,`rolled_back`) | Y | system | Moves forward only, except `committed → rolled_back`. |
| `validation_status` | enum (`not_run`,`failed`,`passed_with_explained_differences`,`passed`,`signed_off`) | Y | system | `signed_off` requires a `validation_signoffs` row. **Analytics (Phase 2) only reads batches with status `signed_off`.** |
| `parse_summary` | jsonb | Y | parser | Frozen counts at parse time (sessions, exercise blocks, set lines, set rows, segments, cardio, unparsed, issues-by-code). Never edited. |
| `error_log` | jsonb | N | system | Exceptions during parsing/commit. |
| `committed_at`, `rolled_back_at` | timestamptz | N | system | Null until the event happens. |
| `notes` | text | N | user | — |

### 1.3 `raw_import_lines`  *(RAW)* — **every physical line of the file, including blank lines**
Concatenating `raw_text` in `line_no` order (with `line_ending`) reproduces the original file exactly; V0 proves it by hash.
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id` | uuid | Y | system | — |
| `import_batch_id` | uuid → import_batches | Y | system | — |
| `line_no` | int (1-based) | Y | parser | Unique with `import_batch_id`. No gaps allowed (V1). |
| `raw_text` | text | Y | parser | **Verbatim**, untrimmed (emoji, smart quotes, trailing spaces preserved). Empty string for blank lines. |
| `line_ending` | enum (`lf`,`crlf`,`cr`,`none`) | Y | parser | `none` only for a final line without terminator. |
| `line_class` | enum (`blank`,`file_header`,`date`,`weekday`,`location`,`title`,`exercise_name`,`set`,`cardio`,`qualifier`,`unparsed`) | Y | parser | **Every line gets exactly one class.** `unparsed` = looked like data but could not be interpreted (kept, flagged). |
| `raw_import_record_id` | uuid → raw_import_records | Y | parser | Blank and header lines belong to the record that contains them (file-header record or the preceding session). |
| `disposition` | enum (`not_applicable`,`committed`,`held_for_review`,`excluded_by_user`,`superseded_duplicate`) | Y | parser → user | `not_applicable` for blank/header. Data lines start as `held_for_review` and move to `committed` at commit. `excluded_by_user` and `superseded_duplicate` require a linked `import_review_decisions` row (reason mandatory). A data line may **not** end the import with no disposition. |
| `committed_set_id` / `committed_cardio_id` / `committed_workout_exercise_id` | uuid | N | system | Link from a source line to the row(s) it produced (one line can produce many set rows via shorthand). Null while held/excluded. |

### 1.4 `raw_import_records`  *(RAW)* — one row per session block (and one for the file header)
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id` | uuid | Y | system | — |
| `import_batch_id` | uuid | Y | system | — |
| `record_kind` | enum (`file_header`,`session`) | Y | parser | — |
| `record_index` | int | Y | parser | Order in file; unique per batch. |
| `start_line`, `end_line` | int | Y | parser | A session starts at its date line (or a weekday line written directly before it) and ends before the next session. Records tile the file with no gaps/overlaps (V1). |
| `raw_text` | text | Y | parser | Verbatim block text (redundant with lines, kept for fast display). |
| `raw_text_sha256` | char(64) | Y | system | Verify-on-read; detects accidental mutation. |
| `content_fingerprint` | char(64) | N | parser | sha256 of the *canonical normalised* body (see `IMPORT_VALIDATION.md` § 3) excluding date/weekday/title, for duplicate detection. Null for `file_header`. |
| `parse_status` | enum (`clean`,`has_info`,`has_warnings`,`has_errors`) | Y | parser | Worst issue severity in the block. |
| `parse_issues` | jsonb | Y (`[]`) | parser | Array of `{code, severity, message, line}`. Codes such as `year_inferred`, `ambiguous_extra_reps`, `ascending_chain`, `missing_reps`, `multiple_dates_in_header`, `out_of_chronological_order`. |
| `parsed_snapshot` | jsonb | Y | parser | The full parser output for this block at parse time (frozen; later parser versions never overwrite it). |
| `review_state` | enum (`pending`,`reviewed`,`auto_accepted`) | Y | system/user | `auto_accepted` only if `parse_status` is `clean` or `has_info` **and** the user enabled auto-accept for those codes. Warnings/errors always need `reviewed`. |
| `workout_id` | uuid → workouts | N | system | Null until committed; null forever if the record was a superseded duplicate or excluded. |

---

## 2. Observed layer (facts only)

### 2.1 `gyms`  *(CAT)*
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `user_id` | uuid | Y | system | — |
| `name` | text | Y | user | e.g. "Home Gym", "School Gym", "Mark Gym Philly", "Drexel". Unique per user. |
| `notes` | text | N | user | — |
| `location_text_variants` | text[] | Y (`{}`) | user | Historical spellings that map here ("(HOME GYM)", "Home Gym"). The mapping is approved by the user, not fuzzy-matched. |

**Gym is not inferred from the date.** Only an explicit location line in the notes (header or mid-session) can set it; otherwise `workouts.gym_id` is `NULL` ("unknown / default gym"). Mid-session location lines are stored as `location_mid_session` issues and the user decides which exercises they apply to.

### 2.2 `exercises`  *(CAT)* — permanent identity of a movement
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id` | uuid | Y | system | Permanent; never reused or merged-away (merging = alias re-pointing + `archived_at`). |
| `user_id` | uuid | N | system | `NULL` = built-in catalog; set = user custom. |
| `canonical_name` | text | Y | user (approved proposal) | Unique per scope (case-insensitive). |
| `primary_muscle_group` | enum `muscle_group` | Y | user (approved proposal) | `unclassified` allowed and **excluded from muscle-group analytics until set**; never guessed. |
| `secondary_muscle_groups` | enum[] | Y (`{}`) | user | Empty = none stated. |
| `equipment_type` | enum `equipment_type` | Y | user | `unknown` allowed. |
| `category` | enum `exercise_category` | Y | user | `other` allowed. |
| `is_unilateral` | boolean | N | user | Null = not stated (affects how third-number "each side" interpretations are offered). |
| `default_weight_unit` | enum `weight_unit` | N | user | Null → each set stays `unresolved` unless its variant or the set says otherwise. |
| `default_weight_basis` | enum `weight_basis` | N | user | e.g. dumbbell = `per_hand` (confirmed). Null → unresolved. |
| `default_increment` | numeric(6,2) | N | user | Used only by Phase 5 progression; no import dependence. |
| `instructions` | text | N | user | — |
| `source` | enum (`seed`,`import`,`user`) | Y | system | Provenance of the record. |
| `archived_at` | timestamptz | N | system | Soft-retire only. |

### 2.3 `exercise_variants`  *(CAT)* — machine / handle / setup that makes weights non-comparable
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `user_id`, `exercise_id` | uuid | Y | system | — |
| `name` | text | Y | user | e.g. "MAG Short", "MAG Wide", "Plate-loaded", "#1", "#2", "New", "Smith". Unique per exercise. `default` is a reserved name for "no variant stated". |
| `weight_unit` | enum `weight_unit` | N | user | e.g. cable stack = `stack_index`. Overrides the exercise default. Null → inherit, else unresolved. |
| `weight_basis` | enum `weight_basis` | N | user | Overrides exercise default. |
| `comparability_group` | text | N | user | Variants sharing a group may be charted together; null = compared only with itself. **Weights are never scaled between variants.** |
| `notes` | text | N | user | — |

### 2.4 `exercise_aliases`  *(CAT)* — historical spellings → exercise (+ variant)
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `user_id` | uuid | Y | system | — |
| `exercise_id` | uuid | Y | user (approval) | — |
| `variant_id` | uuid | N | user | e.g. alias "MAG Wide Lat Pulldown" → exercise *Lat Pulldown*, variant *MAG Wide*. |
| `alias_text` | text | Y | parser | The spelling exactly as written (typos included: "Dumbell"). |
| `normalized_alias` | text | Y | derived | Deterministic key: Unicode NFKC → lowercase → remove parenthetical text (kept as qualifiers) → hyphens → spaces → drop apostrophes/punctuation → collapse whitespace. **No stemming, no fuzzy matching** (plural/typo variants are separate aliases, each approved). Unique per `user_id`. |
| `source` | enum (`seed`,`import_proposal`,`user`) | Y | system | — |
| `approved_at` | timestamptz | Y | user | An alias without approval cannot be used to resolve a name; unapproved proposals live only in the review UI. |
| `first_seen_batch_id` | uuid | N | system | — |

### 2.5 `workouts`  *(OBS)* — one logged session
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `user_id` | uuid | Y | system | — |
| `performed_on` | date | Y | parser (or user decision) | The only required fact. A session whose date cannot be established (`year_unknown`, `invalid_calendar_date`, `multiple_dates_in_header`) **cannot be committed until the user supplies/approves a date** (recorded as a decision). |
| `session_ordinal` | smallint | Y (1) | system | >1 only when the user confirms two genuinely separate sessions on the same date. Unique `(user_id, performed_on, session_ordinal)`. |
| `date_certainty` | enum (`explicit_year`,`inferred_year`,`user_corrected`) | Y | parser/user | `inferred_year` = year derived from the file header and month rollover (files 1–3). `user_corrected` = date changed by an approved decision; original in `original_date_text`. |
| `original_date_text` | text | Y | parser | The date line exactly as written ("January 2nd, 2025"). |
| `weekday_noted` | smallint (0=Sun) | N | parser | What the notes said. **Informational only** — never used to derive the date or the workout type; mismatches become `weekday_mismatch` issues. |
| `title_raw` | text | N | parser | Title line verbatim ("Biceps, Back"). Null if no title was written. |
| `title_muscle_groups` | enum[] | N | derived | Muscle words found in `title_raw`. A label of *intent*; analytics use exercises actually performed. Null when no title. |
| `gym_id` | uuid → gyms | N | user/parser | See § 2.1. Null = unknown. |
| `location_raw` | text[] | N | parser | Verbatim location lines/words. |
| `started_at` | timestamptz | N | — | Always null for imports (no times in notes). |
| `duration_minutes` | int | N | — | Null for imports. (Cardio duration lives in `cardio_entries`.) |
| `status` | enum (`historical_unclassified`,`completed_as_prescribed`,`modified`,`supplemental`,`in_progress`) | Y | system | **All imports = `historical_unclassified`.** Importing 4 years of history must not claim any prescribed workout was completed or advance a future rotation. Reclassification is a later, explicit user action. |
| `counts_toward_rotation` | boolean | N | user | Null = not decided (all imports). |
| `notes` | text | N | user | — |
| `source` | enum (`import`,`manual`) | Y | system | — |
| `import_batch_id`, `raw_import_record_id` | uuid | C (Y if `source=import`) | system | Provenance. |
| `content_fingerprint` | char(64) | N | derived | Same normalisation as the raw record; powers duplicate detection against existing data. |
| `review_state` | enum (`auto_accepted`,`reviewed`) | Y | system/user | — |

### 2.6 `workout_exercises`  *(OBS)* — an exercise block within a session
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `workout_id` | uuid | Y | system | `workout_id` cascades on delete (only used by batch rollback). |
| `exercise_id` | uuid → exercises | Y | user (alias approval) | **A block cannot be committed with an unresolved name.** Unknown names go to the resolution queue (map to existing / create new). |
| `variant_id` | uuid → exercise_variants | N | alias or user | Null = no variant stated (`default`). |
| `exercise_order` | smallint | Y | parser | Order written in the notes (1-based). Unique within workout. |
| `original_label` | text | Y | parser | Exercise-name line verbatim, including parentheses. |
| `qualifiers` | text[] | Y (`{}`) | parser | Parenthetical text from the name, e.g. `8W x 4H`, `#2`, `MAG Short`. Cable setup like `(2H x 8W)` on its own line is kept in `setup_notes`. |
| `setup_notes` | jsonb | Y (`[]`) | parser | `[{after_set, text, source_line}]` for qualifier lines inside a block. |
| `resolution` | enum (`alias_exact`,`user_mapped`,`user_created`) | Y | system | How `exercise_id` was determined. |
| `alias_id` | uuid | N | system | Alias used, if any. |
| `implicit_name` | boolean | Y (false) | parser | True when sets appeared with no name line (e.g. cardio lines under a "Cardio" title). The user must name it or exclude it, with reason. |
| `gym_id` | uuid | N | user | Only if a mid-session location line was assigned to this block. |
| `notes` | text | N | user | — |
| `superset_group_id` | uuid | N | — | Never inferred from the notes; null for all imports. |
| `source_line_start`, `source_line_end` | int | C (Y if import) | parser | Line range in the file. |
| `raw_import_line_id` | uuid | C | parser | Link to the name line. |

*A block with zero sets is legal and kept* (34 exist in the notes: markers like "Abs", section labels, names with no data). It is imported as written so nothing is lost; analytics ignore it.

### 2.7 `workout_sets`  *(OBS)* — **one row per segment** of a logged set
A "set" is one logged line. A line such as `47.5 x 2 / 35 x 10` is one set with two segments (rows sharing `set_number`).
A shorthand line such as `10 x (5 sets)` expands into five sets, each flagged `expanded_from_shorthand` and carrying the original line text.
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `workout_exercise_id` | uuid | Y | system | — |
| `set_number` | smallint | Y | parser | Position of the logged line within the exercise (1-based). Segments of one line share it. |
| `segment_index` | smallint | Y | parser | 1-based within the set. Unique `(workout_exercise_id, set_number, segment_index)`. |
| `drop_segment` | smallint | N | parser | 1..n for each segment of a drop-set chain; null otherwise. |
| `segment_kind` | enum (`main`,`drop`,`continuation`,`partial`,`unresolved_extra`,`unresolved_chain`) | Y | parser | **As parsed; immutable.** `continuation` = same weight, more reps in the same set (e.g. `67.5 x 10 / 5`) or same-weight grip switch (`45 x 8 N -> 45 x 10 H`). `unresolved_*` = meaning depends on the exercise or the line is ambiguous. |
| `resolution` | enum (`rest_pause_round`,`partial_reps`,`assisted_extra_reps`,`drop`,`separate_set`,`kept_unresolved`) | N | user | Set only by an explicit decision/rule. Null while `segment_kind` is `unresolved_*`. **Unresolved segments are excluded from rep totals, volume, PRs and e1RM** (view `v_effective_segments`), never guessed. |
| `set_type` | enum (`working`,`drop`,`failure`,`warmup`,`backoff`) | Y | parser | `drop` when the line has a drop chain, `failure` for `Max`/`Failure`, else `working`. **`warmup`/`backoff` are never inferred** (user decision); they can only come from an explicit user edit. |
| `weight_logged` | numeric(7,2) | N | parser | The number exactly as written (e.g. `47.5`, `15.5`, `137.5`). Null for pure bodyweight ("Body") and bare-rep lines. Max seen 300; one decimal seen, two allowed. |
| `weight_kind` | enum (`external`,`bodyweight`,`added`,`unknown`) | Y | parser | `external` = a weight number; `bodyweight` = "Body" / bodyweight reps; `added` = weight added to bodyweight (`5 (45)`, `10 (10lb)`); `unknown` = bare reps (`10`) pending exercise-level resolution. |
| `weight_unit` | enum `weight_unit` (`lb`,`kg`,`stack_index`,`plate_count`,`unresolved`) | Y | derived at commit | From variant → exercise default; `unresolved` otherwise. **Low cable numbers are `stack_index` (confirmed), never lb.** `unresolved` rows are stored but excluded from numeric analytics until resolved. |
| `weight_basis` | enum `weight_basis` (`total`,`per_hand`,`per_side`,`added_to_bodyweight`,`bodyweight_only`,`assisted_offset`,`unresolved`) | Y | derived at commit | Dumbbells = `per_hand` (confirmed). Never converted to "total" in storage. |
| `reps` | numeric(5,1) | N | parser | **Half reps exist** (48 rows: `5.5`, `0.5`) so reps are decimal. Null when the line has no rep count (`137.5 x`, `125 x Max`) — never filled. Max seen 180. |
| `side` | enum (`left`,`right`) | N | parser | Hand used for this segment's reps, when written (`14 x 8L x 6R` = left 8, right 6). Null = not stated (bilateral or unwritten). Added 2026-12-04 from the user's explanation of this exact line. Analytics must not add left and right reps as separate sets. |
| `duration_seconds` | int | N | parser | For timed entries (`60 x 3:40`, `45 Sec x 100`, `60 seconds underhand`). `mm:ss` converted exactly; raw text retained. |
| `grip` | enum (`normal`,`hammer`) | N | parser | From `N`/`H`/`Normal`/`Hammer`; null = not stated. |
| `is_failure` | boolean | Y (false) | parser | `Max`/`Failure` written. `Failure (13)` records reps=13 (the number written). |
| `rpe`, `rir` | numeric(3,1) | N | — | **Always null for imports** (not in the notes). Only new logging populates them. Never estimated. |
| `tags` | text[] | Y (`{}`) | parser | Normalised from annotations: `spotter`, `no_spotter`, `slow`, `paused`, `both_arms`, `single_arm`, `assisted`, `partial`, `wide`, `negative`, `hold`, `failed`, `pain_mention`, `loose_form`, `partner_assisted`. |
| `annotations` | text[] | Y (`{}`) | parser | All parenthetical text, **verbatim** (nothing discarded, including emoji). |
| `notes` | text[] | Y (`{}`) | parser | Annotation/trailing text not captured by a tag. |
| `raw_set_text` | text | Y | parser | The complete original line. |
| `raw_segment_text` | text | Y | parser | The slice of the line that produced this segment. |
| `source_line` | int | Y | parser | Line number in the file. |
| `raw_import_line_id` | uuid | Y | parser | Link to the raw line. |
| `expanded_from_shorthand` | boolean | Y (false) | parser | See above. |
| `parse_issue_codes` | text[] | Y (`{}`) | parser | e.g. `ambiguous_extra_reps`, `ascending_chain`, `missing_reps`, `bare_reps`. |
| `review_state` | enum (`auto_accepted`,`reviewed`) | Y | system/user | Rows with any warning-level code must be `reviewed`. |
| `excluded_from_strength` | boolean | Y (false) | derived | Stored for index speed, recomputed by a trigger/view: true when tags include `spotter`, `assisted`, `partner_assisted`, `failed`, `partial`, `pain_mention`, or `weight_unit='unresolved'`, or the segment is unresolved. **Excluded ≠ deleted**: rows stay visible in history. |

**Constraints:** `reps IS NULL OR reps >= 0`; `weight_logged IS NULL OR weight_logged >= 0`; `rpe BETWEEN 1 AND 10`; `rir >= 0`;
`weight_kind='bodyweight' → weight_logged IS NULL`; `weight_kind IN ('external','added') → weight_logged IS NOT NULL OR a 'missing_weight' issue code`;
`segment_kind IN ('drop') → drop_segment IS NOT NULL`.

### 2.8 `cardio_entries`  *(OBS)*
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `workout_id` | uuid | Y | system | — |
| `workout_exercise_id` | uuid | N | system | The cardio block it came from, if any. |
| `activity` | text | Y | parser | As written ("Incline Treadmill", "Treadmill", "Cardio"). Mapped to an `exercises` row (category `cardio`) via aliases like any exercise. |
| `bout_index` | smallint | Y | parser | Separate intervals in one session (`4 speed x 8 incline 18.5min` then `3 speed x 15 incline 5min`) = separate bouts. |
| `incline_setting` | numeric(4,1) | N | parser | The number next to "incline" as written. **Unit not assumed** (treadmill "level" vs %), kept as logged. |
| `speed_setting` | numeric(4,1) | N | parser | Number next to "speed". Treated as mph **only as a labelled assumption** (`speed_unit='mph_assumed'`), supported by notes where speed × time = distance (4 × 2 h = 8 mi; 4 mph, 60 min = 4 mi) — to be confirmed. |
| `speed_unit` | enum (`mph_assumed`,`mph_confirmed`,`unknown`) | Y | system | — |
| `duration_minutes` | numeric(6,1) | N | parser | Converts `1 hour 30 min` etc. exactly (90). Null if not written. |
| `distance_miles` | numeric(5,2) | N | parser | As written. |
| `is_total_summary` | boolean | Y (false) | parser | `Total: 5 Miles` summary lines — recorded as their own row, **not added into a bout**. |
| `details_logged` | boolean | Y | parser | **False for a bare "Cardio" marker with no numbers** (you often do an hour of incline treadmill without logging it). Stored as "cardio happened, details not recorded" — duration/distance stay null, never defaulted to an hour. |
| `raw_text` | text[] | Y | parser | Source lines verbatim. |
| `source_lines` | int[] | Y | parser | Line numbers. |
| `raw_import_line_ids` | uuid[] | Y | parser | — |

---

## 3. Decisions, audit and validation evidence

### 3.1 `import_review_decisions`  *(DEC)* — every choice made in the preview
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `user_id`, `import_batch_id` | uuid | Y | system | — |
| `decision_type` | enum (`set_date`,`resolve_exercise_name`,`create_exercise`,`approve_alias`,`assign_variant`,`assign_gym`,`resolve_extra_reps`,`resolve_unresolved_chain`,`edit_set_value`,`split_session`,`merge_sessions`,`exclude_lines`,`choose_duplicate`,`accept_year_inference`,`set_weight_unit`) | Y | user | — |
| `target_raw_import_record_id` / `target_raw_import_line_id` | uuid | C (≥1 required) | user | A decision with no target is invalid. |
| `before_value`, `after_value` | jsonb | Y | system | Parser value vs the user's value. For `exclude_lines`/`choose_duplicate` `after_value` records what was kept. |
| `scope` | enum (`this_line`,`this_session`,`this_exercise_everywhere`,`global_rule`) | Y | user | Broad scopes also create an `interpretation_rules` row, listing exactly which lines were affected. |
| `reason` | text | C (required for exclusions, value edits and duplicate choices) | user | — |
| `decided_at` | timestamptz | Y | system | — |

### 3.2 `interpretation_rules`  *(DEC)* — reusable user rulings
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `user_id` | uuid | Y | system | — |
| `exercise_id`, `variant_id`, `gym_id` | uuid | N | user | Scope of the rule; all null = global. |
| `pattern_kind` | enum (`third_number_extra`,`plus_reps`,`ascending_chain`,`bare_reps_meaning`,`modifier_word`) | Y | user | — |
| `resolution` | text (enum value, see § 2.7) | Y | user | — |
| `created_from_decision_id` | uuid | Y | system | Every rule traces to the decision that created it. |
| `active` | boolean | Y | user | Rules can be disabled; previously affected rows list their rule id in `data_revisions`. |

### 3.3 `data_revisions`  *(DEC)* — append-only audit log for observed data
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `user_id` | uuid | Y | system | — |
| `entity_table`, `entity_id`, `field` | text, uuid, text | Y | system | — |
| `old_value`, `new_value` | jsonb | Y | system | — |
| `reason` | text | Y | user/system | Required (e.g. "import decision #…", "manual correction"). |
| `import_review_decision_id` | uuid | N | system | — |
| `changed_at`, `changed_by` | timestamptz, uuid | Y | system | — |

### 3.4 `validation_runs`  *(VAL)*
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `import_batch_id` | uuid | Y | system | — |
| `stage` | enum (`V0_file`,`V1_lines`,`V2_census`,`V3_values`,`V4_dates`,`V5_ledger`,`V6_db_readback`,`V7_overlap`,`V8_sample`,`V9_anomalies`) | Y | system | — |
| `parser_version` | text | Y | system | — |
| `status` | enum (`passed`,`passed_with_explained_differences`,`failed`) | Y | system | `failed` blocks commit (V0–V5) or sign-off (V6–V8). |
| `started_at`, `finished_at` | timestamptz | Y | system | — |
| `summary` | jsonb | Y | system | Counts of checks by status. |

### 3.5 `validation_checks`  *(VAL)*
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `validation_run_id` | uuid | Y | system | — |
| `check_code` | text | Y | system | e.g. `V2.sessions_per_file`, `V3.numeric_conservation`, `V6.round_trip_session`. |
| `scope`, `scope_ref` | enum (`batch`,`file`,`record`,`line`,`set`), text | Y | system | Where a mismatch occurred. |
| `expected`, `actual` | jsonb | Y | system | The two independently computed values. |
| `status` | enum (`pass`,`fail`,`explained`) | Y | system | `explained` requires `explained_by_decision_id`. |
| `explained_by_decision_id` | uuid | C | user | Only a recorded decision/rule can explain a difference. |
| `details` | jsonb | N | system | — |

### 3.6 `validation_signoffs`  *(VAL)*
| Field | Type | Req | Populated by | Missing / ambiguous handling |
|---|---|---|---|---|
| `id`, `user_id`, `import_batch_id` | uuid | Y | system | — |
| `verdict` | enum (`accepted`,`accepted_with_exceptions`,`rejected`) | Y | user | `rejected` → batch can be rolled back and re-imported. |
| `sampled_record_ids` | uuid[] | Y | system | Exactly which sessions were side-by-side reviewed. |
| `exceptions` | text | C (required for `accepted_with_exceptions`) | user | — |
| `signed_at` | timestamptz | Y | system | — |

---

## 4. Later-phase tables (DRAFT — finalised before their phase)

All are `OBS` unless noted; every one has `id uuid`, `user_id uuid`, timestamps. Observed vs estimated is explicit in column names (`*_estimated`).

| Table | Phase | Key fields (type · req) · missing handling |
|---|---|---|
| `workout_templates` | 3 | `name` text Y · `muscle_groups` enum[] Y · `notes` text N |
| `workout_template_exercises` | 3 | `template_id` Y · `exercise_id` Y · `variant_id` N · `position` smallint Y · `default_sets` smallint N · `target_reps_min/max` smallint N · `rest_seconds` int N · null target = no target set (never defaulted) |
| `training_rotations` | 4 | `name` Y · `is_active` boolean Y · `frequency_rules` jsonb Y(`{}`) · `modified_workout_rule` enum Y (`advance`/`repeat`) · `current_position` smallint Y · `cycle_count` int Y. One active rotation per user. |
| `training_rotation_steps` | 4 | `rotation_id` Y · `template_id` Y · `position` smallint Y · `weekday` smallint N (0=Sun) · unique (rotation, position) |
| `workout_feedback` | 5 | `workout_id` Y · `difficulty` enum (`easy`,`moderate`,`hard`,`extremely_difficult`,`failed_prescribed_reps`) N · `session_rpe` numeric(3,1) N · `fatigue` smallint N · `pain_level` enum (`none`,`minor_discomfort`,`significant_pain`) N · `notes` text N · null = not reported |
| `exercise_feedback` | 5 | `workout_exercise_id` Y (feedback attaches **only** to an exercise actually performed) · same difficulty/pain/RPE/RIR/notes fields · cardio/supplemental feedback cannot be linked to an unrelated lift (FK + check) |
| `fitness_goals` | 5 | `goal_type` enum Y · `exercise_id` C (required for lift goals) · `variant_id` N · `target_value` numeric Y · `target_unit` enum Y · `target_reps` smallint N · `start_value` numeric N (observed at creation, from data) · `target_date` date N · `status` enum Y · projections are **derived**, not stored as facts (`projected_*_estimated` + `confidence` in a cache table) |
| `progress_milestones` | 2 | `exercise_id` N · `milestone_type` enum Y · `achieved_on` date Y · `value` numeric Y · `source_set_id` uuid Y (the observed set that proves it) · derived and rebuildable — corrected history regenerates them |
| `daily_metrics` | 6 | `metric_date` date Y (unique per user) · `morning_weight` numeric(5,1) N · `calories` int N · `protein_g`/`carbs_g`/`fat_g` numeric(6,1) N · `sleep_minutes` int N · `steps` int N · `cardio_minutes` int N · `notes` text N · `source` enum (`manual`,`myfitnesspal`,`apple_health`) Y · `import_batch_id` N · observed values only; smoothed trends are computed and labelled |
| `body_measurements` | 6 | `measured_on` date Y · `site` enum Y · `value_cm` numeric(5,1) Y · `notes` |
| `meals` | 6 | `meal_date` date Y · `eaten_at` timestamptz N · `meal_name` text N · totals nullable (null ≠ 0) · `source` enum Y |
| `meal_items` | 6 | `meal_id` Y · `food_name` text Y · `quantity` numeric N · `unit` text N · macros nullable |

---

## 5. Enumerations (initial values)

- `muscle_group`: `chest`, `upper_back`, `lats`, `traps`, `lower_back`, `front_delts`, `side_delts`, `rear_delts`, `biceps`, `triceps`, `forearms`, `abs`, `obliques`, `quads`, `hamstrings`, `glutes`, `calves`, `cardio`, `other`, `unclassified`.
- `equipment_type`: `barbell`, `ez_bar`, `dumbbell`, `cable`, `machine_stack`, `machine_plate_loaded`, `smith_machine`, `bodyweight`, `cardio_machine`, `other`, `unknown`.
- `exercise_category`: `compound`, `isolation`, `bodyweight`, `core`, `cardio`, `mobility`, `other`.
- `weight_unit`: `lb`, `kg`, `stack_index`, `plate_count`, `unresolved`.
- `weight_basis`: `total`, `per_hand`, `per_side`, `added_to_bodyweight`, `bodyweight_only`, `assisted_offset`, `unresolved`.

## 6. Derived views (never edited, always recomputable)

- `v_effective_segments`: `workout_sets` joined with `resolution` rules; yields counted reps/volume/e1RM-eligible segments (excludes unresolved, tagged-excluded, unresolved-unit rows).
- `v_session_render`: renders each workout back to canonical text for round-trip validation (see `IMPORT_VALIDATION.md` V6).
- `v_import_reconciliation`: per batch/file counts used by V2/V6.

## 7. Open assumptions to confirm before the migration is written

1. **Cardio units**: treat treadmill "speed" as mph (supported by the distance/time maths in the notes) — confirm.
2. **Leg Press / Isometric Leg Hold numbers** (`4 x 10`, `160`): plates per side vs pounds — resolved per variant with you, not assumed.
3. **Rollback semantics**: rolling back a batch deletes its `OBS` rows in one transaction but keeps all `RAW` rows, decisions and validation evidence, and writes a summary `data_revisions` row. (Alternative: soft-void.) Default as stated unless you prefer soft-void.
4. **Muscle group vocabulary** in § 5 — add/remove groups (e.g. split `lats` vs `upper_back`) before it is baked into an enum.
