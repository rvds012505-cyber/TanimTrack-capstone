import handler from '../api/index.js';

process.env.CRON_SECRET='scheduler-test-secret';
function call(path, authorization){return new Promise((resolve)=>{const req={url:path,method:'GET',headers:authorization?{authorization}:{} };const res={statusCode:200,headers:{},writeHead(status,headers){this.statusCode=status;Object.assign(this.headers,headers)},setHeader(name,value){this.headers[name]=value},end(body){resolve({status:this.statusCode,body:JSON.parse(body)})}};handler(req,res);});}
const missing=await call('/api/reminder-worker');
const wrong=await call('/api/sms-status-worker','Bearer wrong-secret');
console.log(JSON.stringify({ok:missing.status===401&&wrong.status===401,reminderStatus:missing.status,smsStatus:wrong.status}));
