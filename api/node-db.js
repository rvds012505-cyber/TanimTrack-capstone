const { Pool, types } = require('pg');
types.setTypeParser(1114, (value) => new Date(`${value.replace(' ', 'T')}Z`));

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');

const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX || 5),
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 10_000,
});

module.exports = { pool };
