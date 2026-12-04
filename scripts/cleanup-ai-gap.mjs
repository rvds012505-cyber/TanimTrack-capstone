import { pool } from '../api/node-db.js';
for (const table of ['watering_tasks','watering_plans','watering_recommendations','fertilizer_tasks','fertilizer_recommendations','plant_analysis_history','plants']) await pool.query(`DELETE FROM ${table} WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'ai-gap-%@example.invalid')`);
await pool.query("DELETE FROM users WHERE email LIKE 'ai-gap-%@example.invalid'");
await pool.end();
