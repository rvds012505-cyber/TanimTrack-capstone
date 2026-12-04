const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('./node-db');
const { normalizeMobile, otpSettings, otp, sendSms } = require('./node-sms');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');

async function transaction(mobile, token, action) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('tanimtrack.reset_mobile',$1,true), set_config('tanimtrack.reset_token',$2,true)", [mobile, token ? digest(token) : '']);
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`password-reset:${mobile}`]);
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

async function passwordReset(data) {
  const mobile = normalizeMobile(data.mobile_number);
  if (!mobile) return { status: 422, payload: { success: false, message: 'Enter a valid Philippine mobile number.' } };
  const settings = otpSettings();
  const generic = { success: true, message: 'If the number is registered, a reset code may arrive.', expires_in_seconds: settings.expiry * 60, resend_after_seconds: settings.cooldown };
  const invalid = { status: 422, payload: { success: false, message: 'The code is invalid or has expired. Request a new code.' } };
  if (data.action === 'send') {
    const code = otp();
    const hash = await bcrypt.hash(code, 12);
    const pending = await transaction(mobile, null, async client => {
      const user = (await client.query('SELECT id FROM users WHERE mobile_number=$1 LIMIT 1', [mobile])).rows[0];
      if (!user) return null;
      const rate = (await client.query("SELECT COUNT(*)::int count, MAX(created_at) latest FROM password_reset_otps WHERE user_id=$1 AND created_at>CURRENT_TIMESTAMP-INTERVAL '1 hour'", [user.id])).rows[0];
      if (rate.count >= 5 || (rate.latest && Date.now() - new Date(rate.latest).getTime() < settings.cooldown * 1000)) return null;
      await client.query('UPDATE password_reset_otps SET consumed_at=COALESCE(consumed_at,CURRENT_TIMESTAMP),verified_token_hash=NULL,verified_until=NULL WHERE user_id=$1', [user.id]);
      return (await client.query("INSERT INTO password_reset_otps (user_id,code_hash,expires_at,last_sent_at,sms_status) VALUES ($1,$2,CURRENT_TIMESTAMP+($3::int * INTERVAL '1 minute'),CURRENT_TIMESTAMP,'pending') RETURNING id", [user.id,hash,settings.expiry])).rows[0];
    });
    if (pending) {
      let sms, failure;
      try { sms = await sendSms(mobile, `Your TanimTrack password reset code is ${code}. It expires in ${settings.expiry} minutes.`); }
      catch (error) { failure = String(error.code || 'provider_error').slice(0,64); }
      await transaction(mobile, null, async client => {
        if (failure) await client.query("UPDATE password_reset_otps SET consumed_at=CURRENT_TIMESTAMP,sms_status='failed',sms_error_code=$1 WHERE id=$2", [failure,pending.id]);
        else await client.query('UPDATE password_reset_otps SET sms_provider=$1,sms_status=$2,sms_batch_id=$3,sms_http_status=$4 WHERE id=$5', ['textbee',sms.data.success?'dispatched':'accepted',sms.data.batch_id,sms.status,pending.id]);
      });
      if (failure) console.error(JSON.stringify({event:'password_reset_sms_failed',code:failure}));
    }
    return { status: 200, payload: generic };
  }
  if (data.action === 'verify') {
    const code = String(data.otp || '');
    if (!/^\d{6}$/.test(code)) return invalid;
    return transaction(mobile, null, async client => {
      const row = (await client.query('SELECT r.* FROM password_reset_otps r JOIN users u ON u.id=r.user_id WHERE u.mobile_number=$1 ORDER BY r.id DESC LIMIT 1 FOR UPDATE OF r', [mobile])).rows[0];
      if (!row || row.consumed_at || new Date(row.expires_at)<=new Date() || Number(row.attempts)>=settings.maxAttempts) return invalid;
      const valid = await bcrypt.compare(code,row.code_hash);
      await client.query('UPDATE password_reset_otps SET attempts=attempts+1 WHERE id=$1', [row.id]);
      if (!valid) return invalid;
      const token = crypto.randomBytes(32).toString('hex');
      await client.query("UPDATE password_reset_otps SET consumed_at=CURRENT_TIMESTAMP,verified_token_hash=$1,verified_until=CURRENT_TIMESTAMP+INTERVAL '5 minutes' WHERE id=$2", [digest(token),row.id]);
      return {status:200,payload:{success:true,message:'The code is verified.',reset_token:token,expires_in_seconds:300}};
    });
  }
  if (data.action === 'reset') {
    const password=String(data.password||''),token=String(data.reset_token||'');
    if (!/^[a-f0-9]{64}$/i.test(token) || Buffer.byteLength(password)<8 || Buffer.byteLength(password)>72 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^\p{L}\p{N}\s]/u.test(password) || /\s/.test(password)) return {status:422,payload:{success:false,message:'Please correct the reset information.'}};
    const hash=await bcrypt.hash(password,12);
    return transaction(mobile,token,async client=>{
      const row=(await client.query('SELECT r.id,r.user_id FROM password_reset_otps r JOIN users u ON u.id=r.user_id WHERE u.mobile_number=$1 AND r.verified_token_hash=$2 AND r.verified_until>CURRENT_TIMESTAMP ORDER BY r.id DESC LIMIT 1 FOR UPDATE OF r',[mobile,digest(token)])).rows[0];
      if(!row)return {status:422,payload:{success:false,message:'The reset authorization has expired.'}};
      const updated=await client.query('UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING id',[hash,row.user_id]);
      if(!updated.rowCount)throw new Error('Password reset account update denied');
      await client.query('UPDATE password_reset_otps SET consumed_at=COALESCE(consumed_at,CURRENT_TIMESTAMP),verified_token_hash=NULL,verified_until=NULL WHERE user_id=$1',[row.user_id]);
      return {status:200,payload:{success:true,message:'Your password has been reset.'}};
    });
  }
  return {status:422,payload:{success:false,message:'Choose a valid password reset action.'}};
}
module.exports={passwordReset};
