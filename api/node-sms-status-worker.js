const {pool}=require('./node-db');
const {advisoryLockName}=require('./node-lock');
const {batchDeliveryStatus}=require('./node-sms');

const TABLES=['registration_otps','password_reset_otps','weather_sms_dispatches'];
async function syncTextbeeStatuses(){
  const client=await pool.connect(); const result={locked:false,checked:0,updated:0};
  try{
    const lock=(await client.query('SELECT pg_try_advisory_lock(hashtext($1))',[advisoryLockName('tanimtrack:sms-status:','global')])).rows[0].pg_try_advisory_lock;
    if(!lock)return result; result.locked=true;
    for(const table of TABLES){
      const rows=(await client.query(`SELECT id,sms_batch_id FROM ${table} WHERE sms_batch_id IS NOT NULL AND sms_status IN ('accepted','dispatched','sent','pending','unknown') AND created_at >= CURRENT_TIMESTAMP - INTERVAL '1 day' AND (sms_status_checked_at IS NULL OR sms_status_checked_at <= CURRENT_TIMESTAMP - INTERVAL '1 minute') ORDER BY created_at ASC LIMIT 5`)).rows;
      for(const row of rows){
        const status=await batchDeliveryStatus(String(row.sms_batch_id)); result.checked++;
        if(!status){await client.query(`UPDATE ${table} SET sms_status_checked_at=CURRENT_TIMESTAMP WHERE id=$1`,[row.id]);continue;}
        const failed=status.status==='failed'; const delivered=['sent','delivered'].includes(status.status);
        const sql=table==='weather_sms_dispatches'
          ? `UPDATE ${table} SET sms_status=$1,sms_status_checked_at=CURRENT_TIMESTAMP,sms_error_code=CASE WHEN $2 THEN $3 WHEN $4 THEN NULL ELSE sms_error_code END WHERE id=$5`
          : `UPDATE ${table} SET sms_status=$1,sms_status_checked_at=CURRENT_TIMESTAMP,sms_error_code=CASE WHEN $2 THEN $3 WHEN $4 THEN NULL ELSE sms_error_code END,consumed_at=CASE WHEN $2 THEN COALESCE(consumed_at,CURRENT_TIMESTAMP) ELSE consumed_at END WHERE id=$5`;
        const updated=await client.query(sql,[status.status,failed,status.error_code||null,delivered,row.id]); result.updated+=updated.rowCount||0;
      }
    }
    return result;
  }finally{if(result.locked){try{await client.query('SELECT pg_advisory_unlock(hashtext($1))',[advisoryLockName('tanimtrack:sms-status:','global')])}catch{}}client.release();}
}
module.exports={syncTextbeeStatuses};
