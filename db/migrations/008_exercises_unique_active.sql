-- Allow reusing a canonical name after the old row is archived
DROP INDEX IF EXISTS exercises_user_name_ci_idx;
CREATE UNIQUE INDEX exercises_user_name_ci_idx
  ON exercises (user_id, lower(canonical_name))
  WHERE user_id IS NOT NULL AND archived_at IS NULL;
