import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../api/node-db.js';
import handler from '../api/index.js';
import { sessionCookie } from '../api/node-auth.js';

const suffix=Date.now(); let userId; let otherId; let plantId; let taskId; let server;
try {
  const hash=await bcrypt.hash('WateringTest!42',10);
  userId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Watering Test',`09${String(suffix).slice(-9)}`,`watering-${suffix}@example.invalid`,hash])).rows[0].id;
  otherId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Other Watering Test',`08${String(suffix).slice(-9)}`,`other-watering-${suffix}@example.invalid`,hash])).rows[0].id;
  plantId=crypto.randomUUID(); await pool.query('INSERT INTO plants (id,user_id,name,species) VALUES ($1,$2,$3,$4)',[plantId,userId,'Watering Fixture','Test plant']);
  server=http.createServer(handler); await new Promise(r=>server.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${server.address().port}`; const cookie=sessionCookie(userId).split(';')[0]; const otherCookie=sessionCookie(otherId).split(';')[0];
  const post=(body,c=cookie)=>fetch(`${base}/api/watering.php`,{method:'POST',headers:{Cookie:c,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const invalid=await post({action:'create-task',plant_id:plantId,scheduled_on:'bad',scheduled_time:'99:99'}); const invalidBody=await invalid.json();
  const created=await post({action:'create-task',plant_id:plantId,scheduled_on:new Date().toISOString().slice(0,10),scheduled_time:'09:30',amount_ml:250}); const createdBody=await created.json(); taskId=createdBody.task_id;
  const schedule=await fetch(`${base}/api/watering.php?month=${new Date().toISOString().slice(0,7)}`,{headers:{Cookie:cookie}}); const scheduleBody=await schedule.json();
  const settings=await post({action:'save-settings',plant_id:plantId,custom_amount_ml:300,custom_frequency_days:2,soil_type:'loam'});
  const second=await post({action:'create-task',plant_id:plantId,scheduled_on:'2099-01-02',scheduled_time:'10:00',reminder_time:'09:30',amount_ml:300}); const secondBody=await second.json(); const secondId=secondBody.task_id;
  const claim=await post({action:'claim-reminder',task_id:secondId}); const rescheduled=await post({action:'reschedule',task_id:secondId,scheduled_on:'2099-01-03',scheduled_time:'11:00'});
  const unauthorized=await post({action:'complete',task_id:taskId},otherCookie); const completed=await post({action:'complete',task_id:taskId});
  const persisted=await pool.query('SELECT status,completed_at FROM watering_tasks WHERE id=$1 AND user_id=$2',[taskId,userId]);
  const ok=Boolean(invalid.status===422&&created.status===201&&schedule.ok&&scheduleBody.tasks?.some(x=>x.id===taskId)&&settings.ok&&claim.ok&&rescheduled.ok&&unauthorized.status===409&&completed.ok&&persisted.rows[0]?.status==='completed'&&persisted.rows[0]?.completed_at);
  console.log(JSON.stringify({ok,invalid:{status:invalid.status,message:invalidBody.message},created:{status:created.status},schedule:{status:schedule.status,tasks:scheduleBody.tasks?.length||0},settings:{status:settings.status},claim:{status:claim.status},reschedule:{status:rescheduled.status},ownership:{status:unauthorized.status},complete:{status:completed.status},persisted:persisted.rows[0]||null}));
} finally { if(server) await new Promise(r=>server.close(r)); if(userId){await pool.query('DELETE FROM watering_tasks WHERE user_id=$1',[userId]);await pool.query('DELETE FROM watering_plans WHERE user_id=$1',[userId]);await pool.query('DELETE FROM farm_activities WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plants WHERE user_id=$1',[userId]);await pool.query('DELETE FROM users WHERE id=$1',[userId]);} if(otherId) await pool.query('DELETE FROM users WHERE id=$1',[otherId]); await pool.end(); }
