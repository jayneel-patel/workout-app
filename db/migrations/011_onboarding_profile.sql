-- Phase 3: onboarding profile fields for new-user starting loads

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS body_mass_kg numeric(5,2)
    CHECK (body_mass_kg IS NULL OR body_mass_kg > 0),
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

COMMENT ON COLUMN users.body_mass_kg IS 'Self-reported body mass from onboarding; not a daily weigh-in.';
COMMENT ON COLUMN users.onboarding_completed_at IS 'When the user finished the starting-profile wizard; null = not onboarded.';
