SET @otp_status_check_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'registration_otps' AND column_name = 'sms_status_checked_at'
);
SET @otp_status_check_sql = IF(@otp_status_check_column = 0, 'ALTER TABLE registration_otps ADD COLUMN sms_status_checked_at DATETIME NULL AFTER sms_error_code', 'SELECT 1');
PREPARE otp_status_check_statement FROM @otp_status_check_sql;
EXECUTE otp_status_check_statement;
DEALLOCATE PREPARE otp_status_check_statement;

SET @otp_status_check_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'password_reset_otps' AND column_name = 'sms_status_checked_at'
);
SET @otp_status_check_sql = IF(@otp_status_check_column = 0, 'ALTER TABLE password_reset_otps ADD COLUMN sms_status_checked_at DATETIME NULL AFTER sms_error_code', 'SELECT 1');
PREPARE otp_status_check_statement FROM @otp_status_check_sql;
EXECUTE otp_status_check_statement;
DEALLOCATE PREPARE otp_status_check_statement;
