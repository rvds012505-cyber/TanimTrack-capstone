import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../api/node-db.js';
import handler from '../api/index.js';
import { sessionCookie } from '../api/node-auth.js';

const suffix=Date.now(); let userId; let otherId; let plantId; let scanId; let recommendationId; let taskId; let server;
try {
  const hash=await bcrypt.hash('FertilizerTest!42',10);
  userId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Fertilizer Test',`09${String(suffix).slice(-9)}`,`fertilizer-${suffix}@example.invalid`,hash])).rows[0].id;
  otherId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Other Fertilizer Test',`08${String(suffix).slice(-9)}`,`other-fertilizer-${suffix}@example.invalid`,hash])).rows[0].id;
  plantId=crypto.randomUUID(); scanId=crypto.randomUUID(); recommendationId=crypto.randomUUID();
  await pool.query('INSERT INTO plants (id,user_id,name,species) VALUES ($1,$2,$3,$4)',[plantId,userId,'Fertilizer Fixture','Tomato']);
  await pool.query('INSERT INTO plant_analysis_history (id,user_id,plant_id,plant_name,health_status,analysis_result) VALUES ($1,$2,$3,$4,$5,$6)',[scanId,userId,plantId,'Fertilizer Fixture','Healthy',JSON.stringify({plant_health:'Healthy',analysis:'Synthetic fixture'})]);
  await pool.query(`INSERT INTO fertilizer_recommendations (id,user_id,plant_id,source_scan_id,context_hash,decision,fertilizer_category,nutrient_stress,confidence,recommended_on,guidance,reason,warnings) VALUES ($1,$2,$3,$4,$5,'apply','organic','not_indicated','moderate','2099-01-02',$6,$7,$8)`,[recommendationId,userId,plantId,scanId,`fixture-${suffix}`,'Use the product label.','Fixture recommendation','[]']);
  server=http.createServer(handler); await new Promise(r=>server.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${server.address().port}`; const cookie=sessionCookie(userId).split(';')[0]; const otherCookie=sessionCookie(otherId).split(';')[0];
  const post=(body,c=cookie)=>fetch(`${base}/api/care.php`,{method:'POST',headers:{Cookie:c,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const get=await fetch(`${base}/api/care.php?month=2099-01`,{headers:{Cookie:cookie}}); const getBody=await get.json();
  const invalid=await post({action:'record-application',plant_id:plantId,product_name:'',applied_on:'bad'});
  const scheduled=await post({action:'schedule-recommendation',plant_id:plantId,recommendation_id:recommendationId,scheduled_time:'09:00'}); const scheduledBody=await scheduled.json(); taskId=scheduledBody.task_id;
  const unauthorized=await post({action:'complete',task_id:taskId},otherCookie); const completed=await post({action:'complete',task_id:taskId});
  const persisted=await pool.query('SELECT status,completed_at FROM fertilizer_tasks WHERE id=$1 AND user_id=$2',[taskId,userId]);
  const ok=get.ok&&getBody.success===true&&invalid.status===422&&scheduled.ok&&Boolean(taskId)&&unauthorized.status===409&&completed.ok&&persisted.rows[0]?.status==='completed';
  console.log(JSON.stringify({ok,get:{status:get.status,tasks:getBody.tasks?.length||0},invalid:{status:invalid.status},schedule:{status:scheduled.status},ownership:{status:unauthorized.status},complete:{status:completed.status},persisted:persisted.rows[0]||null,liveGeminiAssessment:'separate'}));
} finally { if(server) await new Promise(r=>server.close(r)); if(userId){await pool.query('DELETE FROM fertilizer_tasks WHERE user_id=$1',[userId]);await pool.query('DELETE FROM fertilizer_recommendations WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plant_analysis_history WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plants WHERE user_id=$1',[userId]);await pool.query('DELETE FROM users WHERE id=$1',[userId]);} if(otherId) await pool.query('DELETE FROM users WHERE id=$1',[otherId]); await pool.end(); }
