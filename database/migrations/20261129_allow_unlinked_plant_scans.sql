SET @unlinked_scan_plant_not_nullable = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'plant_analysis_history'
    AND column_name = 'plant_id'
    AND is_nullable = 'NO'
);
SET @unlinked_scan_sql = IF(
  @unlinked_scan_plant_not_nullable = 1,
  'ALTER TABLE plant_analysis_history MODIFY COLUMN plant_id CHAR(36) NULL DEFAULT NULL',
  'SELECT 1'
);
PREPARE unlinked_scan_statement FROM @unlinked_scan_sql;
EXECUTE unlinked_scan_statement;
DEALLOCATE PREPARE unlinked_scan_statement;
