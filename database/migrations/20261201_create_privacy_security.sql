-- Versioned consent, user-owned requests, and privacy/security audit events.
CREATE TABLE IF NOT EXISTS `policy_versions` (
  `policy_key` ENUM('privacy_policy', 'terms') NOT NULL,
  `version` VARCHAR(32) NOT NULL,
  `is_current` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`policy_key`, `version`),
  KEY `idx_policy_versions_current` (`policy_key`, `is_current`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `policy_versions` (`policy_key`, `version`, `is_current`) VALUES
  ('privacy_policy', 'v1', 1),
  ('terms', 'v1', 1);

CREATE TABLE IF NOT EXISTS `privacy_consents` (
  `user_id` BIGINT(20) UNSIGNED NOT NULL,
  `policy_key` ENUM('privacy_policy', 'terms') NOT NULL,
  `policy_version` VARCHAR(32) NOT NULL,
  `accepted_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `policy_key`, `policy_version`),
  KEY `idx_privacy_consents_policy` (`policy_key`, `policy_version`, `accepted_at`),
  CONSTRAINT `fk_privacy_consents_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT `fk_privacy_consents_version` FOREIGN KEY (`policy_key`, `policy_version`)
    REFERENCES `policy_versions` (`policy_key`, `version`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `data_access_requests` (
  `id` BIGINT(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT(20) UNSIGNED NOT NULL,
  `request_type` ENUM('access', 'deletion') NOT NULL,
  `status` ENUM('pending', 'in_review', 'fulfilled', 'rejected', 'canceled') NOT NULL DEFAULT 'pending',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `resolved_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_data_access_requests_owner_status` (`user_id`, `status`, `request_type`),
  CONSTRAINT `fk_data_access_requests_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `security_audit_logs` (
  `id` BIGINT(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT(20) UNSIGNED NULL DEFAULT NULL,
  `event_type` VARCHAR(64) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_security_audit_owner_time` (`user_id`, `created_at`),
  CONSTRAINT `fk_security_audit_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `registration_otps`
  ADD COLUMN `privacy_policy_version` VARCHAR(32) NULL DEFAULT NULL,
  ADD COLUMN `terms_version` VARCHAR(32) NULL DEFAULT NULL,
  ADD COLUMN `consented_at` DATETIME NULL DEFAULT NULL;
