import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../api/node-db.js';
import handler from '../api/index.js';
import { sessionCookie } from '../api/node-auth.js';

const suffix=Date.now(); let userId; let plantId; let scanId; let server;
try {
  const hash=await bcrypt.hash('FertilizerAiTest!42',10);
  userId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Fertilizer AI Test',`09${String(suffix).slice(-9)}`,`fertilizer-ai-${suffix}@example.invalid`,hash])).rows[0].id;
  plantId=crypto.randomUUID(); scanId=crypto.randomUUID();
  await pool.query('INSERT INTO plants (id,user_id,name,species) VALUES ($1,$2,$3,$4)',[plantId,userId,'Fertilizer AI Fixture','Tomato']);
  await pool.query('INSERT INTO plant_analysis_history (id,user_id,plant_id,plant_name,health_status,detected_issue,recommendations,analysis_result) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',[scanId,userId,plantId,'Fertilizer AI Fixture','Healthy','No visible issue',JSON.stringify(['Maintain balanced nutrition']),JSON.stringify({plant_health:'Healthy',analysis:'Healthy tomato fixture; no measured nutrient deficiency.'})]);
  server=http.createServer(handler); await new Promise(r=>server.listen(0,'127.0.0.1',r)); const cookie=sessionCookie(userId).split(';')[0];
  const response=await fetch(`http://127.0.0.1:${server.address().port}/api/care.php`,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'assess',plant_id:plantId,language:'English'})}); const data=await response.json();
  console.log(JSON.stringify({ok:response.ok&&data.success===true,status:response.status,success:Boolean(data.success),cached:Boolean(data.cached),decision:data.recommendation?.decision||null,category:data.recommendation?.fertilizer_category||null,message:data.message||null}));
} finally { if(server) await new Promise(r=>server.close(r)); if(userId){await pool.query('DELETE FROM fertilizer_tasks WHERE user_id=$1',[userId]);await pool.query('DELETE FROM fertilizer_recommendations WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plant_analysis_history WHERE user_id=$1',[userId]);await pool.query('DELETE FROM plants WHERE user_id=$1',[userId]);await pool.query('DELETE FROM users WHERE id=$1',[userId]);} await pool.end(); }
