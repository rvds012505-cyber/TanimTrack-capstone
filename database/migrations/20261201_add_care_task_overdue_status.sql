SET @watering_status_type = (
  SELECT column_type FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'watering_tasks' AND column_name = 'status'
);
SET @watering_status_sql = IF(
  LOCATE('overdue', LOWER(@watering_status_type)) = 0,
  'ALTER TABLE watering_tasks MODIFY COLUMN status ENUM(''pending'', ''overdue'', ''completed'', ''cancelled'') NOT NULL DEFAULT ''pending''',
  'SELECT 1'
);
PREPARE care_overdue_statement FROM @watering_status_sql;
EXECUTE care_overdue_statement;
DEALLOCATE PREPARE care_overdue_statement;

SET @watering_slot_expression = (
  SELECT generation_expression FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'watering_tasks' AND column_name = 'status_slot'
);
SET @watering_slot_sql = IF(
  LOCATE('overdue', LOWER(@watering_slot_expression)) = 0,
  'ALTER TABLE watering_tasks DROP INDEX uq_watering_task_slot_status, MODIFY COLUMN status_slot TINYINT GENERATED ALWAYS AS (CASE WHEN status IN (''pending'', ''overdue'') THEN 1 WHEN status = ''completed'' THEN 2 ELSE NULL END) STORED, ADD UNIQUE KEY uq_watering_task_slot_status (user_id, plant_id, scheduled_on, scheduled_time, status_slot)',
  'SELECT 1'
);
PREPARE care_overdue_statement FROM @watering_slot_sql;
EXECUTE care_overdue_statement;
DEALLOCATE PREPARE care_overdue_statement;

SET @fertilizer_status_type = (
  SELECT column_type FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'fertilizer_tasks' AND column_name = 'status'
);
SET @fertilizer_status_sql = IF(
  LOCATE('overdue', LOWER(@fertilizer_status_type)) = 0,
  'ALTER TABLE fertilizer_tasks MODIFY COLUMN status ENUM(''pending'', ''overdue'', ''completed'', ''cancelled'') NOT NULL DEFAULT ''pending''',
  'SELECT 1'
);
PREPARE care_overdue_statement FROM @fertilizer_status_sql;
EXECUTE care_overdue_statement;
DEALLOCATE PREPARE care_overdue_statement;

UPDATE notifications
SET event_key = CONCAT(
  'care-task:watering:',
  IF(notification_type = 'watering_overdue', 'overdue:', 'due:'),
  related_record_id
)
WHERE related_module = 'watering'
  AND related_record_id IS NOT NULL
  AND notification_type IN ('watering_due', 'watering_overdue', 'watering_reminder')
  AND event_key = CONCAT('care-task:watering:', related_record_id);

UPDATE notifications
SET event_key = CONCAT(
  'care-task:fertilizer:',
  IF(notification_type = 'fertilizer_overdue', 'overdue:', 'due:'),
  related_record_id
)
WHERE related_module = 'plant-care'
  AND related_record_id IS NOT NULL
  AND notification_type IN ('fertilizer_due', 'fertilizer_overdue')
  AND event_key = CONCAT('care-task:fertilizer:', related_record_id);
