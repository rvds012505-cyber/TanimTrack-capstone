import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../api/node-db.js';
import handler from '../api/index.js';
import { sessionCookie } from '../api/node-auth.js';

const suffix=Date.now(); let userId; let otherId; let plantId; let scanId; let taskId; let server;
try {
  const hash=await bcrypt.hash('FarmReportsTest!42',10);
  userId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Farm Report Test',`09${String(suffix).slice(-9)}`,`farm-report-${suffix}@example.invalid`,hash])).rows[0].id;
  otherId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Other Farm Report Test',`08${String(suffix).slice(-9)}`,`other-farm-report-${suffix}@example.invalid`,hash])).rows[0].id;
  plantId=crypto.randomUUID(); scanId=crypto.randomUUID(); taskId=crypto.randomUUID();
  await pool.query('INSERT INTO plants (id,user_id,name,species) VALUES ($1,$2,$3,$4)',[plantId,userId,'Report Fixture','Tomato']);
  await pool.query(`INSERT INTO plant_analysis_history (id,user_id,plant_id,plant_name,health_status,analysis_result,detected_issue,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,CURRENT_TIMESTAMP)`,[scanId,userId,plantId,'Report Fixture','Healthy',JSON.stringify({plant_health:'Healthy',analysis:'Synthetic healthy fixture'}),'None']);
  await pool.query(`INSERT INTO watering_tasks (id,user_id,plant_id,scheduled_on,scheduled_time,amount_ml,status) VALUES ($1,$2,$3,CURRENT_DATE,'09:00',300,'completed')`,[taskId,userId,plantId]);
  server=http.createServer(handler); await new Promise(r=>server.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${server.address().port}`; const cookie=sessionCookie(userId).split(';')[0]; const otherCookie=sessionCookie(otherId).split(';')[0]; const range='from=2020-01-01&to=2099-12-31';
  const report=await fetch(`${base}/api/farm-reports.php?${range}`,{headers:{Cookie:cookie}}); const data=await report.json();
  const filtered=await fetch(`${base}/api/farm-reports.php?${range}&plant_id=${plantId}`,{headers:{Cookie:cookie}}); const filteredData=await filtered.json();
  const unauthorized=await fetch(`${base}/api/farm-reports.php?${range}&plant_id=${plantId}`,{headers:{Cookie:otherCookie}}); const invalid=await fetch(`${base}/api/farm-reports.php?from=2099-12-31&to=2020-01-01`,{headers:{Cookie:cookie}});
  const ok=report.ok&&data.summary?.registered_plants===1&&data.summary?.health_distribution?.Healthy?.count===1&&data.watering_activity?.completed===1&&data.watering_history?.length===1&&filtered.ok&&filteredData.selected_plant_id===plantId&&unauthorized.status===404&&invalid.status===422;
  console.log(JSON.stringify({ok,report:{status:report.status,registered:data.summary?.registered_plants,healthy:data.summary?.health_distribution?.Healthy,completedWaterings:data.watering_activity?.completed},filtered:{status:filtered.status,selected:filteredData.selected_plant_id},ownership:{status:unauthorized.status},invalidRange:{status:invalid.status}}));
} finally { if(server) await new Promise(r=>server.close(r)); if(userId){await pool.query('DELETE FROM watering_tasks WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plant_analysis_history WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plants WHERE user_id=$1',[userId]);await pool.query('DELETE FROM users WHERE id=$1',[userId]);} if(otherId) await pool.query('DELETE FROM users WHERE id=$1',[otherId]); await pool.end(); }
