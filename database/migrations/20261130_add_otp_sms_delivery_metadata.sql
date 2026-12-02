SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'code_hash'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN code_hash VARCHAR(255) NULL AFTER user_id', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'otp_hash'
);
SET @otp_sms_sql = IF(@otp_sms_column > 0, 'UPDATE password_reset_otps SET code_hash = otp_hash WHERE code_hash IS NULL', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

ALTER TABLE password_reset_otps MODIFY COLUMN code_hash VARCHAR(255) NOT NULL;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'last_sent_at'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN last_sent_at DATETIME NULL AFTER attempts', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

UPDATE password_reset_otps SET last_sent_at = created_at WHERE last_sent_at IS NULL;
ALTER TABLE password_reset_otps MODIFY COLUMN last_sent_at DATETIME NOT NULL;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'verified_token_hash'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN verified_token_hash CHAR(64) NULL DEFAULT NULL AFTER last_sent_at', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'verified_until'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN verified_until DATETIME NULL DEFAULT NULL AFTER verified_token_hash', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_index = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND index_name = 'idx_password_reset_verified_token_hash'
);
SET @otp_sms_sql = IF(@otp_sms_index = 0, 'ALTER TABLE password_reset_otps ADD KEY idx_password_reset_verified_token_hash (verified_token_hash)', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'registration_otps' AND column_name = 'sms_provider'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE registration_otps ADD COLUMN sms_provider VARCHAR(24) NULL AFTER consumed_at', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'registration_otps' AND column_name = 'sms_status'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE registration_otps ADD COLUMN sms_status VARCHAR(16) NULL AFTER sms_provider', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'registration_otps' AND column_name = 'sms_batch_id'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE registration_otps ADD COLUMN sms_batch_id VARCHAR(255) NULL AFTER sms_status', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'registration_otps' AND column_name = 'sms_http_status'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE registration_otps ADD COLUMN sms_http_status SMALLINT UNSIGNED NULL AFTER sms_batch_id', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'registration_otps' AND column_name = 'sms_error_code'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE registration_otps ADD COLUMN sms_error_code VARCHAR(64) NULL AFTER sms_http_status', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'sms_provider'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN sms_provider VARCHAR(24) NULL AFTER consumed_at', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'sms_status'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN sms_status VARCHAR(16) NULL AFTER sms_provider', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'sms_batch_id'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN sms_batch_id VARCHAR(255) NULL AFTER sms_status', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'sms_http_status'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN sms_http_status SMALLINT UNSIGNED NULL AFTER sms_batch_id', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;

SET @otp_sms_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'sms_error_code'
);
SET @otp_sms_sql = IF(@otp_sms_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN sms_error_code VARCHAR(64) NULL AFTER sms_http_status', 'SELECT 1');
PREPARE otp_sms_statement FROM @otp_sms_sql;
EXECUTE otp_sms_statement;
DEALLOCATE PREPARE otp_sms_statement;
