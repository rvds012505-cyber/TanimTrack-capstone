import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import {pool} from '../api/node-db.js';
import {processReminders} from '../api/node-reminder-worker.js';

const suffix=Date.now(); const email=`weather-worker-${suffix}@example.invalid`; let userId; const location=`Worker Fixture ${suffix}`; const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
try{
  process.env.NODE_ENV='test'; process.env.TANIMTRACK_TEST_USER_ID=''; process.env.TANODBUKID_WEATHER_DAILY_TIME='00:00'; process.env.TANODBUKID_CLIMATE_LOCATION=location;
  userId=(await pool.query('INSERT INTO users (full_name,mobile_number,email,password_hash,profile_setup_completed_at,daily_weather_notifications,daily_weather_sms) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP,1,0) RETURNING id',['Weather Worker Test',`09${String(suffix).slice(-9)}`,email,await bcrypt.hash('WeatherWorker!42',10)])).rows[0].id;
  process.env.TANIMTRACK_TEST_USER_ID=String(userId);
  await pool.query('INSERT INTO weather_current (location_name,latitude,longitude,temperature,relative_humidity,precipitation,weather_code,observed_at,fetched_at) VALUES ($1,14.8,120.9,30,70,0,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)',[location]);
  await pool.query("INSERT INTO weather_forecasts (location_name,forecast_kind,forecast_at,temperature_max,precipitation,precipitation_probability,weather_code,fetched_at) VALUES ($1,'daily',$2,32,0,20,1,CURRENT_TIMESTAMP)",[location,`${date} 12:00:00`]);
  const first=await processReminders(); const second=await processReminders();
  const count=(await pool.query("SELECT COUNT(*)::int AS count FROM notifications WHERE user_id=$1 AND event_key=$2",[userId,`weather-daily:${date}`])).rows[0].count;
  console.log(JSON.stringify({ok:first.weather===1&&second.weather===0&&count===1,first,second,notificationCount:count,smsSent:false}));
}finally{
  if(userId){await pool.query('DELETE FROM notifications WHERE user_id=$1',[userId]);await pool.query('DELETE FROM weather_sms_dispatches WHERE user_id=$1',[userId]);}
  await pool.query('DELETE FROM weather_forecasts WHERE location_name=$1',[location]);await pool.query('DELETE FROM weather_current WHERE location_name=$1',[location]);if(userId){await pool.query('DELETE FROM users WHERE id=$1',[userId]);}await pool.end();
}
