import fs from 'node:fs';
import pg from 'pg';

const envLine = fs.readFileSync('.env', 'utf8')
  .split(/\r?\n/)
  .find((line) => line.startsWith('DATABASE_URL='));
if (!envLine) throw new Error('DATABASE_URL is missing from .env');

const client = new pg.Client({
  connectionString: envLine.slice('DATABASE_URL='.length),
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
});

try {
  await client.connect();
  const info = await client.query('SELECT current_database() AS database, current_user AS user, version() AS version');
  const tables = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
  console.log(JSON.stringify({
    ok: true,
    database: info.rows[0].database,
    user: info.rows[0].user,
    version: info.rows[0].version.split(' on ')[0],
    tables: tables.rows.map(({ table_name: tableName }) => tableName),
  }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, code: error.code ?? null, message: error.message.replace(/password=[^ ]+/gi, 'password=<redacted>') }));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
