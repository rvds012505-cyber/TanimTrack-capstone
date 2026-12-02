SET @plant_maturity_column = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'plants'
    AND column_name = 'estimated_maturity_days'
);
SET @plant_maturity_sql = IF(
  @plant_maturity_column = 0,
  'ALTER TABLE plants ADD COLUMN estimated_maturity_days SMALLINT UNSIGNED NULL DEFAULT NULL AFTER planted_on',
  'SELECT 1'
);
PREPARE plant_maturity_statement FROM @plant_maturity_sql;
EXECUTE plant_maturity_statement;
DEALLOCATE PREPARE plant_maturity_statement;
