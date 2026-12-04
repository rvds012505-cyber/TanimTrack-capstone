import http from 'node:http';
import bcrypt from 'bcryptjs';
import { pool } from '../api/node-db.js';
import handler from '../api/index.js';
import { sessionCookie } from '../api/node-auth.js';
const suffix=Date.now(); let userId; let server;
try { const hash=await bcrypt.hash('ProtectedTest!42',10); userId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',['Protected Test',`09${String(suffix).slice(-9)}`,`protected-${suffix}@example.invalid`,hash])).rows[0].id; server=http.createServer(handler); await new Promise(r=>server.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${server.address().port}`; const unauth=await fetch(`${base}/api/protected-page.php?page=dashboard`,{redirect:'manual'}); const auth=await fetch(`${base}/api/protected-page.php?page=dashboard`,{headers:{Cookie:sessionCookie(userId).split(';')[0]}}); console.log(JSON.stringify({ok:unauth.status===302&&auth.status===200,unauthorized:{status:unauth.status,location:unauth.headers.get('location')},authorized:{status:auth.status,contentType:auth.headers.get('content-type')}})); } finally {if(server)await new Promise(r=>server.close(r));if(userId)await pool.query('DELETE FROM users WHERE id=$1',[userId]);await pool.end();}
