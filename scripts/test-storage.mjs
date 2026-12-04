import fs from 'node:fs/promises';
import { uploadObject, createSignedUrl, deleteObject, storageConfig } from '../api/node-storage.js';
const bucket = process.env.SUPABASE_SCAN_BUCKET || 'plant-scans';
const image = await fs.readFile('scanner.jpg');
const cfg = storageConfig();
if (!cfg.url || !cfg.key) { console.log(JSON.stringify({ ok: false, reason: 'storage configuration missing' })); process.exit(2); }
const uploaded = await uploadObject(bucket, 'test-cleanup', 'image/jpeg', image);
const signedUrl = await createSignedUrl(bucket, uploaded.path, 300);
const authorized = await fetch(signedUrl);
const unauthorized = await fetch(`${cfg.url}/storage/v1/object/${encodeURIComponent(bucket)}/${uploaded.path}`);
const deleted = await deleteObject(bucket, uploaded.path);
console.log(JSON.stringify({ ok: uploaded.configured && authorized.ok && !unauthorized.ok && deleted, bucket, uploaded: true, authorizedStatus: authorized.status, unauthorizedStatus: unauthorized.status, deleted }));
