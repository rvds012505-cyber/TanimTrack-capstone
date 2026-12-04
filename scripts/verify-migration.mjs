import fs from 'node:fs';
import pg from 'pg';

const envLine = fs.readFileSync('.env', 'utf8').split(/\r?\n/).find((line) => line.startsWith('DATABASE_URL='));
if (!envLine) throw new Error('DATABASE_URL is missing from .env');
const client = new pg.Client({ connectionString: envLine.slice('DATABASE_URL='.length), ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const tables = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name");
  const result = [];
  for (const { table_name: tableName } of tables.rows) {
    const columns = await client.query('SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position', ['public', tableName]);
    const constraints = await client.query('SELECT tc.constraint_name, tc.constraint_type FROM information_schema.table_constraints tc WHERE tc.table_schema = $1 AND tc.table_name = $2 ORDER BY tc.constraint_name', ['public', tableName]);
    const indexes = await client.query('SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname', ['public', tableName]);
    const count = await client.query(`SELECT COUNT(*)::bigint AS count FROM "${tableName.replaceAll('"', '""')}"`);
    result.push({ table: tableName, columns: columns.rows, constraints: constraints.rows, indexes: indexes.rows, count: Number(count.rows[0].count) });
  }
  console.log(JSON.stringify({ ok: true, tableCount: result.length, totalRecords: result.reduce((sum, item) => sum + item.count, 0), tables: result }, null, 2));
} finally { await client.end(); }
