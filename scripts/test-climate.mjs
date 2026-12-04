import http from 'node:http';
import handler from '../api/index.js';

let server;
try {
  server=http.createServer(handler); await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const response=await fetch(`http://127.0.0.1:${server.address().port}/api/climate.php`); const data=await response.json();
  const live=Boolean(response.ok&&data.provider==='Open-Meteo'&&data.current&&Array.isArray(data.hourly)&&Array.isArray(data.daily));
  console.log(JSON.stringify({ok:live||response.status===503,status:response.status,provider:data.provider||null,currentAvailable:Boolean(data.current),hourly:data.hourly?.length||0,daily:data.daily?.length||0,refreshError:data.freshness?.refresh_error||data.message||null,deterministicFixture:false}));
} finally { if(server) await new Promise(r=>server.close(r)); }
