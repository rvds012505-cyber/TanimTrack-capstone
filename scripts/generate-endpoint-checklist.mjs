import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const apiDir = path.join(root, 'api');
const phpFiles = (await fs.readdir(apiDir)).filter((name) => name.endsWith('.php')).sort();

const sourceFiles = [];
async function walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'uploads'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (/\.(html|js|jsx|ts|tsx|php)$/.test(entry.name)) sourceFiles.push(full);
  }
}
await walk(root);

const phpData = new Map();
for (const file of phpFiles) {
  const text = await fs.readFile(path.join(apiDir, file), 'utf8');
  const methods = [...text.matchAll(/require_method\(\s*['"]([A-Z]+)['"]\s*\)/g)].map((m) => m[1]);
  const tables = [...text.matchAll(/\b(?:FROM|INTO|UPDATE|JOIN)\s+`?([a-zA-Z_][a-zA-Z0-9_]*)`?/gi)]
    .map((m) => m[1].toLowerCase())
    .filter((name) => !['select', 'set', 'values'].includes(name));
  const uniqueTables = [...new Set(tables)].sort();
  const auth = /session_user\s*\(|require_authenticated_user\s*\(|protected_page\s*\(|current_user\s*\(/.test(text)
    ? 'Authenticated (source checks session/user)'
    : 'Not detected / helper or worker';
  const frontend = [];
  for (const source of sourceFiles) {
    const sourceText = await fs.readFile(source, 'utf8');
    if (sourceText.includes(file)) frontend.push(path.relative(root, source).replaceAll('\\', '/'));
  }
  phpData.set(file, { methods: [...new Set(methods)], tables: uniqueTables, auth, frontend });
}

const implemented = new Set(['session.php', 'login.php', 'logout.php', 'plants.php', 'profile.php', 'chat.php', 'scan.php', 'farm-activities.php', 'notifications.php', 'reports.php', 'plant-monitoring.php', 'plant-care-checklist.php', 'watering.php', 'farm-reports.php', 'climate.php', 'care.php', 'privacy-security.php', 'protected-page.php', 'register.php', 'verify-registration.php', 'password-reset.php', 'profile-phone.php']);
const partial = new Set(['common.php']);
const lines = [
  '# TanimTrack endpoint migration checklist',
  '',
  `Generated: ${new Date().toISOString()}`,
  '',
  'This inventory is source-derived. A missing source method means the PHP file may dispatch through `$_SERVER[REQUEST_METHOD]` or be a helper/worker.',
  '',
  '| Original PHP endpoint | Methods | Request/response evidence | Authentication | Database dependencies | Node status | Actual testing | Frontend references |',
  '|---|---|---|---|---|---|---|---|',
];
for (const file of phpFiles) {
  const item = phpData.get(file);
  const status = implemented.has(file) ? 'Implemented' : partial.has(file) ? 'Partial / shared helper' : 'Not ported';
  const testing = file === 'chat.php' || file === 'scan.php' || file === 'farm-activities.php' || file === 'notifications.php' || file === 'reports.php' || file === 'plant-monitoring.php' || file === 'plant-care-checklist.php'
    ? 'Authenticated Gemini E2E passed; temporary records cleaned'
    : file === 'watering.php' ? 'Authenticated database E2E passed; temporary records cleaned'
    : file === 'farm-reports.php' ? 'Authenticated report-calculation E2E passed; temporary records cleaned'
    : file === 'climate.php' ? 'Live Open-Meteo integration passed; database snapshot verified'
    : file === 'care.php' ? 'Authenticated fertilizer database E2E and live Gemini assessment passed; temporary records cleaned'
    : file === 'privacy-security.php' ? 'Authenticated CSRF, consent, access-request, password-change, and isolated deletion E2E passed'
    : file === 'protected-page.php' ? 'Authenticated and unauthenticated page-guard E2E passed'
    : file === 'verify-registration.php' || file === 'password-reset.php' ? 'Seeded OTP workflow E2E passed; no SMS sent'
    : file === 'register.php' ? 'Validation and downstream verification tested; SMS send intentionally not exercised'
    : file === 'profile-phone.php' ? 'Authentication and validation tests passed; SMS send intentionally not exercised'
    : implemented.has(file) ? 'Local route/auth guard tests' : 'Not tested in Node';
  const methods = item.methods.length ? item.methods.join(', ') : 'Dynamic / helper';
  const request = item.frontend.length ? 'Frontend fetch references found' : 'Inspect PHP request parsing';
  const refs = item.frontend.length ? item.frontend.join('<br>') : '—';
  const tableText = item.tables.length ? item.tables.map((t) => '`' + t + '`').join(', ') : 'No SQL table pattern detected';
  lines.push('| `' + file + '` | ' + methods + ' | ' + request + ' | ' + item.auth + ' | ' + tableText + ' | **' + status + '** | ' + testing + ' | ' + refs + ' |');
}
lines.push('', '## Scope notes', '', '- Implemented routes are backed by `api/index.js`; all other public PHP modules still require porting and verification.', '- No original MySQL record dump was found or invented; the Supabase database contains the previously verified schema and repository seed rows.', '- External SMS/email/Gemini calls are not marked passed unless credentials are available and an actual safe test is performed.');
await fs.mkdir(path.join(root, 'docs'), { recursive: true });
await fs.writeFile(path.join(root, 'docs/endpoint-migration-checklist.md'), `${lines.join('\n')}\n`, 'utf8');
console.log(`Generated ${path.relative(root, 'docs/endpoint-migration-checklist.md')} for ${phpFiles.length} PHP files.`);
