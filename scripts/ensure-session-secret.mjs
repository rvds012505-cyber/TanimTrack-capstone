import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const file = '.env';
const text = await fs.readFile(file, 'utf8');
if (/^SESSION_SECRET=.+$/m.test(text)) { console.log(JSON.stringify({ present: true, generated: false })); process.exit(0); }
await fs.appendFile(file, `${text.endsWith('\n') ? '' : '\n'}SESSION_SECRET=${crypto.randomBytes(32).toString('base64url')}\n`);
console.log(JSON.stringify({ present: true, generated: true }));
