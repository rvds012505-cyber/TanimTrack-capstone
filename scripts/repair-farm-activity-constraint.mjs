import { pool } from '../api/node-db.js';

const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query('ALTER TABLE farm_activities DROP CONSTRAINT IF EXISTS chk_farm_activities_activity_type_values');
  await client.query(`ALTER TABLE farm_activities ADD CONSTRAINT chk_farm_activities_activity_type_values
    CHECK (activity_type IN ('Plant Growth', 'Garden Log', 'Climate Risk', 'Harvest', 'Watering', 'Fertilizer'))`);
  await client.query('COMMIT');
  console.log(JSON.stringify({ ok: true, constraint: 'chk_farm_activities_activity_type_values' }));
} catch (error) {
  await client.query('ROLLBACK');
  console.error(error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
