ALTER TABLE users
  ADD COLUMN profile_setup_completed_at DATETIME NULL DEFAULT NULL;

UPDATE users
SET profile_setup_completed_at = COALESCE(created_at, UTC_TIMESTAMP())
WHERE profile_setup_completed_at IS NULL;
