import fs from 'node:fs';
import pg from 'pg';

const envLine = fs.readFileSync('.env', 'utf8').split(/\r?\n/).find((line) => line.startsWith('DATABASE_URL='));
const client = new pg.Client({ connectionString: envLine.slice('DATABASE_URL='.length), ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query('BEGIN');
  const user = await client.query("INSERT INTO users (full_name, mobile_number, email, password_hash, profile_setup_completed_at) VALUES ('CRUD Test', '09999999999', 'crud-test@example.invalid', 'test-only', CURRENT_TIMESTAMP) RETURNING id");
  const plant = await client.query("INSERT INTO plants (id, user_id, name, species) VALUES (gen_random_uuid()::text, $1, 'CRUD Test Plant', 'Test species') RETURNING id, user_id", [user.rows[0].id]);
  const read = await client.query('SELECT p.name, u.email FROM plants p JOIN users u ON u.id = p.user_id WHERE p.id = $1', [plant.rows[0].id]);
  if (read.rows[0]?.email !== 'crud-test@example.invalid') throw new Error('CRUD read-back mismatch');
  await client.query('ROLLBACK');
  console.log(JSON.stringify({ ok: true, insertedAndReadBack: true, rolledBack: true }));
} finally { await client.end(); }
