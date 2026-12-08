-- Decisions, audit, and validation evidence

CREATE TABLE import_review_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  import_batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  decision_type decision_type NOT NULL,
  target_raw_import_record_id uuid REFERENCES raw_import_records(id),
  target_raw_import_line_id uuid REFERENCES raw_import_lines(id),
  before_value jsonb NOT NULL,
  after_value jsonb NOT NULL,
  scope decision_scope NOT NULL,
  reason text,
  decided_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT import_review_decisions_target_chk CHECK (
    target_raw_import_record_id IS NOT NULL OR target_raw_import_line_id IS NOT NULL
  ),
  CONSTRAINT import_review_decisions_reason_chk CHECK (
    decision_type NOT IN ('exclude_lines', 'choose_duplicate', 'edit_set_value')
    OR (reason IS NOT NULL AND length(trim(reason)) > 0)
  )
);
CREATE INDEX import_review_decisions_batch_idx ON import_review_decisions (import_batch_id);
CREATE INDEX import_review_decisions_user_id_idx ON import_review_decisions (user_id);

CREATE TABLE interpretation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  exercise_id uuid REFERENCES exercises(id),
  variant_id uuid REFERENCES exercise_variants(id),
  gym_id uuid REFERENCES gyms(id),
  pattern_kind pattern_kind NOT NULL,
  resolution text NOT NULL,
  created_from_decision_id uuid NOT NULL REFERENCES import_review_decisions(id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX interpretation_rules_user_id_idx ON interpretation_rules (user_id);

CREATE TABLE data_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  entity_table text NOT NULL,
  entity_id uuid NOT NULL,
  field text NOT NULL,
  old_value jsonb NOT NULL,
  new_value jsonb NOT NULL,
  reason text NOT NULL,
  import_review_decision_id uuid REFERENCES import_review_decisions(id),
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX data_revisions_entity_idx ON data_revisions (entity_table, entity_id);
CREATE INDEX data_revisions_user_id_idx ON data_revisions (user_id);

CREATE TABLE validation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  stage validation_stage NOT NULL,
  parser_version text NOT NULL,
  status validation_run_status NOT NULL,
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX validation_runs_batch_idx ON validation_runs (import_batch_id);

CREATE TABLE validation_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  validation_run_id uuid NOT NULL REFERENCES validation_runs(id) ON DELETE CASCADE,
  check_code text NOT NULL,
  scope check_scope NOT NULL,
  scope_ref text,
  expected jsonb NOT NULL,
  actual jsonb NOT NULL,
  status check_status NOT NULL,
  explained_by_decision_id uuid REFERENCES import_review_decisions(id),
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT validation_checks_explained_chk CHECK (
    status <> 'explained' OR explained_by_decision_id IS NOT NULL
  )
);
CREATE INDEX validation_checks_run_idx ON validation_checks (validation_run_id);

CREATE TABLE validation_signoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  import_batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  verdict signoff_verdict NOT NULL,
  sampled_record_ids uuid[] NOT NULL DEFAULT '{}',
  exceptions text,
  signed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT validation_signoffs_exceptions_chk CHECK (
    verdict <> 'accepted_with_exceptions'
    OR (exceptions IS NOT NULL AND length(trim(exceptions)) > 0)
  )
);
CREATE INDEX validation_signoffs_batch_idx ON validation_signoffs (import_batch_id);
CREATE INDEX validation_signoffs_user_id_idx ON validation_signoffs (user_id);
