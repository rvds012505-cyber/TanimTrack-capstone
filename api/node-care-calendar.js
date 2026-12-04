const localDate = value => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const dateOnly = value => value instanceof Date ? value.toISOString().slice(0,10) : String(value).slice(0,10);
function taskStatus(row, today) {
  return row.status === 'completed' ? 'completed' : row.status === 'cancelled' ? 'cancelled' : row.scheduled_on < today ? 'overdue' : row.scheduled_on === today ? 'due_today' : 'upcoming';
}
async function careCalendar(userId, month, query, fertilizerRows) {
  const today=localDate(new Date());
  const rows=(await query(userId,`SELECT c.*,COALESCE(p.name,h.plant_name,'Unlinked scan') AS plant_name,h.image_path
    FROM plant_care_checklist_items c LEFT JOIN plants p ON p.id=c.plant_id AND p.user_id=c.user_id
    JOIN plant_analysis_history h ON h.id=c.source_scan_id AND h.user_id=c.user_id
    WHERE c.user_id=$1 AND c.due_at IS NOT NULL ORDER BY c.due_at,c.id`,[userId])).rows;
  const checklist=rows.map(r=>{
    const due=new Date(r.due_at), scheduled_on=localDate(due);
    const scheduled_time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(due);
    const status=r.is_completed?'completed':due<new Date()?'overdue':'pending';
    return {id:String(r.id),plant_id:r.plant_id,source_scan_id:r.source_scan_id,plant_name:r.plant_name,plant_image_url:r.image_path?`/api/plant-monitoring.php?image=${encodeURIComponent(r.source_scan_id)}`:null,task_type:'checklist',task_text:r.task_text,due_at:r.due_at,scheduled_on,scheduled_time,status,display_status:status==='overdue'?'overdue':taskStatus({status,scheduled_on},today)};
  });
  const fertilizer=fertilizerRows.map(r=>{const task={...r,id:String(r.id),scheduled_on:dateOnly(r.scheduled_on),scheduled_time:String(r.scheduled_time).slice(0,5)};return {...task,display_status:taskStatus(task,today)};});
  return {today,tasks:[...fertilizer.filter(r=>r.scheduled_on.startsWith(month)),...checklist.filter(r=>r.scheduled_on.startsWith(month))],tasks_due_today:fertilizer.filter(r=>r.scheduled_on===today&&r.status==='pending'),overdue_tasks:fertilizer.filter(r=>r.display_status==='overdue'),checklist_tasks_due_today:checklist.filter(r=>r.scheduled_on===today&&r.status==='pending'),checklist_overdue_tasks:checklist.filter(r=>r.status==='overdue')};
}
async function syncChecklistNotifications(userId, query) {
  await query(userId,`INSERT INTO notifications (user_id,notification_type,title,message,related_module,event_key)
    SELECT u.id,'daily_weather','Today’s weather',
      'Open-Meteo forecast for ' || w.location_name || ': high ' || f.temperature_max::text || '°C, rain chance ' || COALESCE(f.precipitation_probability::text,'unavailable') || '%. Check soil moisture before watering. Official advisories: pagasa.dost.gov.ph/weather',
      'climate','weather-daily:' || to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila','YYYY-MM-DD')
    FROM users u CROSS JOIN weather_current w JOIN weather_forecasts f ON f.location_name=w.location_name
    WHERE u.id=$1 AND u.daily_weather_notifications=1 AND f.forecast_kind='daily'
      AND f.forecast_at::date=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date
      AND w.fetched_at>CURRENT_TIMESTAMP-INTERVAL '6 hours'
      AND f.fetched_at>CURRENT_TIMESTAMP-INTERVAL '6 hours'
    ORDER BY w.fetched_at DESC LIMIT 1 ON CONFLICT (user_id,event_key) DO NOTHING`,[userId]);
  await query(userId,`INSERT INTO notifications (user_id,notification_type,title,message,related_module,related_record_id,related_plant_id,scheduled_at,event_key)
    SELECT user_id,CASE WHEN due_at<=CURRENT_TIMESTAMP THEN 'care_checklist_overdue' ELSE 'care_checklist_approaching' END,
    CASE WHEN due_at<=CURRENT_TIMESTAMP THEN 'Plant care task is overdue' ELSE 'Plant care task is due soon' END,
    task_text,'care-checklist',id,plant_id,due_at,
    'care-checklist:' || CASE WHEN due_at<=CURRENT_TIMESTAMP THEN 'overdue:' ELSE 'approaching:' END || id::text || ':' || COALESCE(reminder_cycle,0)::text
    FROM plant_care_checklist_items WHERE user_id=$1 AND is_completed=0 AND due_at<=CURRENT_TIMESTAMP+INTERVAL '1 hour'
    ON CONFLICT (user_id,event_key) DO NOTHING`,[userId]);
  await query(userId,`UPDATE notifications n SET is_completed=1,is_read=1 FROM plant_care_checklist_items c WHERE n.user_id=$1 AND c.user_id=n.user_id AND n.related_record_id=c.id AND n.related_module='care-checklist' AND c.is_completed=1`,[userId]);
}
module.exports={careCalendar,syncChecklistNotifications,localDate,dateOnly,taskStatus};
