SET @reports_fk = (
  SELECT COUNT(*)
  FROM information_schema.referential_constraints
  WHERE constraint_schema = DATABASE()
    AND table_name = 'reports'
    AND constraint_name = 'fk_reports_user'
);
SET @migration_sql = IF(
  @reports_fk > 0,
  'ALTER TABLE reports DROP FOREIGN KEY fk_reports_user',
  'SELECT 1'
);
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

ALTER TABLE reports MODIFY user_id BIGINT(20) UNSIGNED NULL DEFAULT NULL;

ALTER TABLE reports
  ADD CONSTRAINT fk_reports_user FOREIGN KEY (user_id) REFERENCES users (id)
  ON UPDATE CASCADE ON DELETE SET NULL;

UPDATE data_access_requests
SET status = 'canceled',
    resolved_at = COALESCE(resolved_at, UTC_TIMESTAMP())
WHERE request_type = 'deletion'
  AND status IN ('pending', 'in_review');

UPDATE policy_versions
SET is_current = 0
WHERE policy_key IN ('privacy_policy', 'terms');

INSERT INTO policy_versions (policy_key, version, is_current)
VALUES
  ('privacy_policy', 'v2', 1),
  ('terms', 'v2', 1)
ON DUPLICATE KEY UPDATE is_current = 1;
