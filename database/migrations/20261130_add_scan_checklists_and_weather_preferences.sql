SET @migration_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'preferred_language'
);
SET @migration_sql = IF(@migration_column = 0, 'ALTER TABLE users ADD COLUMN preferred_language VARCHAR(16) NOT NULL DEFAULT ''Filipino''', 'SELECT 1');
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @migration_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'daily_weather_notifications'
);
SET @migration_sql = IF(@migration_column = 0, 'ALTER TABLE users ADD COLUMN daily_weather_notifications TINYINT(1) NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @migration_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'daily_weather_sms'
);
SET @migration_sql = IF(@migration_column = 0, 'ALTER TABLE users ADD COLUMN daily_weather_sms TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @migration_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'notifications' AND column_name = 'localized_content'
);
SET @migration_sql = IF(@migration_column = 0, 'ALTER TABLE notifications ADD COLUMN localized_content JSON NULL AFTER message', 'SELECT 1');
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

CREATE TABLE IF NOT EXISTS `plant_care_checklist_items` (
  `id` CHAR(36) NOT NULL,
  `user_id` BIGINT(20) UNSIGNED NOT NULL,
  `source_scan_id` CHAR(36) NOT NULL,
  `plant_id` CHAR(36) NULL,
  `item_key` CHAR(64) NOT NULL,
  `task_text` VARCHAR(500) NOT NULL,
  `due_at` DATETIME NULL,
  `is_completed` TINYINT(1) NOT NULL DEFAULT 0,
  `completed_at` DATETIME NULL,
  `reminder_cycle` INT UNSIGNED NOT NULL DEFAULT 0,
  `approaching_reminder_sent_at` DATETIME NULL,
  `overdue_reminder_sent_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_plant_care_checklist_scan_item` (`user_id`, `source_scan_id`, `item_key`),
  UNIQUE KEY `uq_plant_care_checklist_owner` (`user_id`, `id`),
  KEY `idx_plant_care_checklist_due` (`user_id`, `is_completed`, `due_at`),
  KEY `idx_plant_care_checklist_scan` (`user_id`, `source_scan_id`, `created_at`),
  CONSTRAINT `fk_plant_care_checklist_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT `fk_plant_care_checklist_scan` FOREIGN KEY (`user_id`, `source_scan_id`) REFERENCES `plant_analysis_history` (`user_id`, `id`)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT `fk_plant_care_checklist_plant` FOREIGN KEY (`user_id`, `plant_id`) REFERENCES `plants` (`user_id`, `id`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `weather_sms_dispatches` (
  `id` BIGINT(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT(20) UNSIGNED NOT NULL,
  `local_date` DATE NOT NULL,
  `sms_status` ENUM('reserved', 'accepted', 'dispatched', 'pending', 'sent', 'delivered', 'failed', 'unknown') NOT NULL DEFAULT 'reserved',
  `sms_batch_id` VARCHAR(128) NULL,
  `sms_error_code` VARCHAR(64) NULL,
  `sms_status_checked_at` DATETIME NULL,
  `attempted_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_weather_sms_user_day` (`user_id`, `local_date`),
  KEY `idx_weather_sms_status_check` (`sms_status`, `sms_status_checked_at`, `created_at`),
  CONSTRAINT `fk_weather_sms_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
