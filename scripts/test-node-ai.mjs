import http from 'node:http';
import fs from 'node:fs/promises';
import { pool } from '../api/node-db.js';
import handler from '../api/index.js';
import { sessionCookie } from '../api/node-auth.js';
import bcrypt from 'bcryptjs';

const email = `node-ai-test-${Date.now()}@example.invalid`;
let userId;
let server;
try {
  const passwordHash = await bcrypt.hash('NodeAiTest!42', 10);
  const inserted = await pool.query(`INSERT INTO users (full_name, mobile_number, email, password_hash, profile_setup_completed_at)
    VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP) RETURNING id`, ['Node AI Test User', `09${String(Date.now()).slice(-9)}`, email, passwordHash]);
  userId = inserted.rows[0].id;
  server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const cookie = sessionCookie(userId).split(';')[0];
  const base = `http://127.0.0.1:${port}`;
  const chat = await fetch(`${base}/api/chat.php`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'What is one safe way to check whether my plant needs water?', language: 'English' }) });
  const chatBody = await chat.json();
  const activity = await fetch(`${base}/api/farm-activities.php`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ activity_type: 'Plant Growth', activity_date: '2026-12-04', title: 'Node test log', details: 'Temporary authenticated activity test.', plant_id: null, related_plant: 'Test garden', growth_stage: 'Seedling' }) });
  const activityBody = await activity.json();
  const report = await fetch(`${base}/api/reports.php`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Node test report', description: 'Temporary authenticated report test.', category: 'tips', location: 'Test location' }) });
  const reportBody = await report.json();
  const notifications = await fetch(`${base}/api/notifications.php`, { headers: { Cookie: cookie } });
  const notificationsBody = await notifications.json();
  const image = await fs.readFile('scanner.jpg');
  const boundary = `----TanimTrackTest${Date.now()}`;
  const chunks = [];
  const field = (name, value) => chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  field('language', 'English'); field('persist_scan', '1');
  chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="scan_image"; filename="scanner.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), image, Buffer.from(`\r\n--${boundary}--\r\n`));
  const scan = await fetch(`${base}/api/scan.php`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': `multipart/form-data; boundary=${boundary}` }, body: Buffer.concat(chunks) });
  const scanBody = await scan.json();
  const checklist = await fetch(`${base}/api/plant-care-checklist.php`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ensure', scan_id: scanBody.scan_id }) });
  const checklistBody = await checklist.json();
  const monitoring = await fetch(`${base}/api/plant-monitoring.php?history=all`, { headers: { Cookie: cookie } });
  const monitoringBody = await monitoring.json();
  const saved = await pool.query('SELECT COUNT(*)::int AS count FROM plant_analysis_history WHERE user_id=$1', [userId]);
  const storageReference = await pool.query('SELECT COUNT(*)::int AS count FROM plant_analysis_history WHERE user_id=$1 AND image_path IS NOT NULL', [userId]);
  const chatSaved = await pool.query('SELECT COUNT(*)::int AS count FROM ai_chat_messages WHERE user_id=$1', [userId]);
  console.log(JSON.stringify({ ok: chat.ok && scan.ok && checklist.ok && activity.ok && report.ok && notifications.ok && monitoring.ok && chatBody.success === true && scanBody.success === true && checklistBody.success === true && activityBody.success === true && reportBody.success === true && notificationsBody.success === true && monitoringBody.success === true && Number(saved.rows[0].count) > 0 && Number(storageReference.rows[0].count) > 0 && Number(chatSaved.rows[0].count) > 0, chat: { status: chat.status, success: chatBody.success === true, answerChars: typeof chatBody.answer === 'string' ? chatBody.answer.length : 0 }, scan: { status: scan.status, success: scanBody.success === true, scanSaved: scanBody.scan_saved === true, storageReferencePersisted: Number(storageReference.rows[0].count) > 0, healthStatus: scanBody.health_status || null }, checklist: { status: checklist.status, success: checklistBody.success === true, itemCount: Array.isArray(checklistBody.items) ? checklistBody.items.length : 0 }, farmActivities: { status: activity.status, success: activityBody.success === true }, reports: { status: report.status, success: reportBody.success === true }, notifications: { status: notifications.status, success: notificationsBody.success === true }, plantMonitoring: { status: monitoring.status, success: monitoringBody.success === true, scanCount: Array.isArray(monitoringBody.scans) ? monitoringBody.scans.length : 0 }, persisted: { chatMessages: chatSaved.rows[0].count, scans: saved.rows[0].count } }));
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (userId) {
    await pool.query('DELETE FROM plant_care_checklist_items WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM plant_analysis_history WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM farm_activities WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM reports WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM ai_chat_messages WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM ai_conversations WHERE user_id=$1', [userId]);
    await pool.query('DELETE FROM users WHERE id=$1', [userId]);
  }
  await pool.end();
}
