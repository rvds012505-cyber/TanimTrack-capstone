const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const sent = [], reservations = new Set();
const client = { release() {}, async query(sql, params=[]) {
  if(sql.includes('pg_try_advisory_lock')) return {rows:[{pg_try_advisory_lock:true}]};
  if(sql.includes('FROM weather_current')) return {rows:[{location_name:'Test Garden',temperature:30,precipitation:0,weather_code:1}]};
  if(sql.includes('FROM weather_forecasts')) return {rows:[{forecast_at:today,temperature_max:32,precipitation:0,precipitation_probability:20,weather_code:1}]};
  if(sql.includes('FROM users WHERE')) return {rows:[{id:1,mobile_number:'test-opted-in',preferred_language:'English',daily_weather_notifications:0,daily_weather_sms:1},{id:2,mobile_number:'test-opted-out',preferred_language:'English',daily_weather_notifications:0,daily_weather_sms:0}]};
  if(sql.includes('INSERT INTO weather_sms_dispatches')) { const key=params.join(':'); if(reservations.has(key)) return {rowCount:0,rows:[]}; reservations.add(key); return {rowCount:1,rows:[{id:1}]}; }
  return {rowCount:0,rows:[]};
}};
const moduleMock={exports:{}};
vm.runInNewContext(fs.readFileSync('api/node-reminder-worker.js','utf8'),{module:moduleMock,require(name){
  if(name==='./node-db') return {pool:{connect:async()=>client}};
  if(name==='./node-lock') return {advisoryLockName:(...v)=>v.join('')};
  if(name==='./node-notification-localization') return {localizedNotificationContent:()=>({})};
  if(name==='./node-sms') return {sendSms:async(number,message)=>{sent.push({number,message});return {data:{success:true,batch_id:'test'}}}};
  throw Error('Unexpected module '+name);
},process:{env:{TANODBUKID_WEATHER_DAILY_TIME:'00:00'}},Intl,Date,console});
(async()=>{
  await moduleMock.exports.processReminders({sendWeatherSms:false}); assert.equal(sent.length,0);
  await moduleMock.exports.processReminders({sendWeatherSms:true});
  await moduleMock.exports.processReminders({sendWeatherSms:true});
  assert.equal(sent.length,1); assert.equal(sent[0].number,'test-opted-in');
  assert.match(sent[0].message,/Open-Meteo/); assert.match(sent[0].message,/PAGASA/);
  console.log('Passed: opted-in SMS, opt-out respected, in-app-only mode, daily deduplication, source labels.');
})().catch(error=>{console.error(error);process.exitCode=1});
