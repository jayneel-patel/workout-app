-- Remember a published workout's status while it is opened for editing in Train.
-- Canceling the edit restores that status instead of marking the workout skipped.

ALTER TABLE workouts
  ADD COLUMN IF NOT EXISTS editing_from_status workout_status;
