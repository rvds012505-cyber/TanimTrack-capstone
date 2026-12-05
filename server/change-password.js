const bcrypt = require('bcryptjs');
async function changePassword(userId, current, next, transact) {
  if (!current || Buffer.byteLength(current)>72 || Buffer.byteLength(next)<8 || Buffer.byteLength(next)>72 || !/[A-Z]/.test(next) || !/[a-z]/.test(next) || !/[0-9]/.test(next) || !/[^\p{L}\p{N}\s]/u.test(next) || /\s/u.test(next)) {
    return {status:422,payload:{success:false,message:'Enter your current password and a new password that meets the account requirements.'}};
  }
  const hash=await bcrypt.hash(next,12);
  return transact(userId,async client=>{
    const row=(await client.query('SELECT password_hash,mobile_number FROM users WHERE id=$1 FOR UPDATE',[userId])).rows[0];
    if (!row || !(await bcrypt.compare(current,row.password_hash))) return {status:403,payload:{success:false,message:'The current password is incorrect.'}};
    const saved=await client.query('UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING password_hash',[hash,userId]);
    if(saved.rowCount!==1 || saved.rows[0].password_hash!==hash) throw new Error('Password update was not confirmed');
    await client.query("SELECT set_config('tanimtrack.reset_mobile',$1,true)",[row.mobile_number]);
    await client.query('UPDATE password_reset_otps SET consumed_at=COALESCE(consumed_at,CURRENT_TIMESTAMP),verified_token_hash=NULL,verified_until=NULL WHERE user_id=$1',[userId]);
    return {status:200,payload:{success:true,message:'Your password has been changed successfully. Use your new password the next time you sign in.'}};
  });
}
module.exports={changePassword};
