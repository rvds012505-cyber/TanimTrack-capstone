import http from 'node:http';
import crypto from 'node:crypto';
import { pool } from '../api/node-db.js';
import handler from '../api/index.js';
import { sessionCookie } from '../api/node-auth.js';
import bcrypt from 'bcryptjs';

const suffix = Date.now(); let userId; let otherId; let server;
try {
  const hash = await bcrypt.hash('ChecklistTest!42', 10);
  const user = await pool.query(`INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id`, ['Checklist Test', `09${String(suffix).slice(-9)}`, `checklist-${suffix}@example.invalid`, hash]); userId = user.rows[0].id;
  const other = await pool.query(`INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id`, ['Other Checklist Test', `08${String(suffix).slice(-9)}`, `other-checklist-${suffix}@example.invalid`, hash]); otherId = other.rows[0].id;
  const plantId = crypto.randomUUID(); const scanId = crypto.randomUUID();
  await pool.query('INSERT INTO plants (id,user_id,name,species) VALUES ($1,$2,$3,$4)', [plantId,userId,'Checklist Fixture','Test plant']);
  await pool.query(`INSERT INTO plant_analysis_history (id,user_id,plant_id,plant_name,health_status,severity,confidence,recommendations,prevention_tips,analysis_result) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [scanId,userId,plantId,'Checklist Fixture','Uncertain','Unknown','Medium',JSON.stringify(['Check soil moisture']),JSON.stringify(['Inspect leaves']),JSON.stringify({recommendations:['Check soil moisture'],prevention_tips:['Inspect leaves'],analysis:'Synthetic test fixture'})]);
  server = http.createServer(handler); await new Promise((resolve) => server.listen(0,'127.0.0.1',resolve)); const base=`http://127.0.0.1:${server.address().port}`; const cookie=sessionCookie(userId).split(';')[0]; const otherCookie=sessionCookie(otherId).split(';')[0];
  const req = (body, headers={}) => fetch(`${base}/api/plant-care-checklist.php`, {method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  const ensured = await req({action:'ensure',scan_id:scanId}); const ensuredBody=await ensured.json(); const item=ensuredBody.items?.[0];
  const get = await fetch(`${base}/api/plant-care-checklist.php?scan_id=${scanId}`,{headers:{Cookie:cookie}}); const getBody=await get.json();
  const complete = item ? await req({action:'complete',item_id:item.id,completed:true}) : {ok:false,status:0};
  const schedule = item ? await req({action:'schedule',item_id:item.id,due_at:'2026-12-20T09:30'}) : {ok:false,status:0};
  const unauthorized = await fetch(`${base}/api/plant-care-checklist.php?scan_id=${scanId}`,{headers:{Cookie:otherCookie}});
  const persisted = await pool.query('SELECT COUNT(*)::int AS count FROM plant_care_checklist_items WHERE user_id=$1 AND source_scan_id=$2 AND is_completed=1 AND due_at IS NOT NULL',[userId,scanId]);
  console.log(JSON.stringify({ok:ensured.ok&&get.ok&&complete.ok&&schedule.ok&&unauthorized.status===404&&persisted.rows[0].count===1,ensure:{status:ensured.status,items:ensuredBody.items?.length||0},get:{status:get.status,items:getBody.items?.length||0},complete:{status:complete.status},schedule:{status:schedule.status},unauthorized:{status:unauthorized.status},persisted:{completedAndScheduled:persisted.rows[0].count}}));
} finally { if(server) await new Promise((resolve)=>server.close(resolve)); if(userId){await pool.query('DELETE FROM plant_care_checklist_items WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plant_analysis_history WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plants WHERE user_id=$1',[userId]);await pool.query('DELETE FROM users WHERE id=$1',[userId]);} if(otherId) await pool.query('DELETE FROM users WHERE id=$1',[otherId]); await pool.end(); }
