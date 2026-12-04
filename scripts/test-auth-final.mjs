import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../api/node-db.js';
import handler from '../api/index.js';
import { sessionCookie } from '../api/node-auth.js';
import { deviceStatus } from '../api/node-sms.js';
import { verifyTurnstile } from '../api/node-turnstile.js';

const suffix=Date.now(); let userId; let server;
try {
  const keys=['TEXTBEE_BASE_URL','TEXTBEE_API_KEY','TEXTBEE_DEVICE_ID','VITE_TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY']; const configured=Object.fromEntries(keys.map(k=>[k,Boolean(String(process.env[k]||'').trim())]));
  const textbee=await deviceStatus(); const turnstile=await verifyTurnstile('invalid-test-token');
  const hash=await bcrypt.hash('AuthFinal!42',10); userId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Auth Final Test',`09${String(suffix).slice(-9)}`,`auth-final-${suffix}@example.invalid`,hash])).rows[0].id;
  server=http.createServer(handler); await new Promise(r=>server.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${server.address().port}`,cookie=sessionCookie(userId).split(';')[0];
  const invalidRegister=await fetch(`${base}/api/register.php`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({first_name:'A'})}); const invalidReset=await fetch(`${base}/api/password-reset.php`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'verify',mobile_number:'09123456789',otp:'bad'})}); const invalidPhone=await fetch(`${base}/api/profile-phone.php`,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'verify',otp:'bad'})}); const unauthPhone=await fetch(`${base}/api/profile-phone.php`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'send',mobile_number:'09123456789'})});
  console.log(JSON.stringify({configured,textbee:{status:textbee.status||null,ok:Boolean(textbee.ok),deviceIdMatched:Boolean(textbee.device?.id)},turnstile:{status:turnstile.code,accepted:turnstile.ok},endpoints:{registerInvalid:invalidRegister.status,resetInvalid:invalidReset.status,phoneInvalid:invalidPhone.status,phoneUnauthorized:unauthPhone.status},smsSent:false}));
} finally {if(server)await new Promise(r=>server.close(r));if(userId)await pool.query('DELETE FROM users WHERE id=$1',[userId]);await pool.end();}
