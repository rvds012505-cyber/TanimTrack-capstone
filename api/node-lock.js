const crypto=require('node:crypto');
function advisoryLockName(prefix,identity){if(!prefix||Buffer.byteLength(prefix)>63)throw new Error('Invalid advisory lock prefix.');return `${prefix}${crypto.createHash('sha256').update(String(identity)).digest('hex').slice(0,64-Buffer.byteLength(prefix))}`;}
module.exports={advisoryLockName};
