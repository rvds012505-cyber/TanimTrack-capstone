const crypto = require('node:crypto');

function storageConfig() {
  return { url: process.env.SUPABASE_URL?.replace(/\/$/, ''), key: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY };
}

async function uploadObject(bucket, prefix, mimeType, data) {
  const { url, key } = storageConfig();
  if (!url || !key) return { configured: false, path: null };
  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const path = `${prefix}/${crypto.randomBytes(16).toString('hex')}.${extension}`;
  const response = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucket)}/${path}`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': mimeType, 'x-upsert': 'false' }, body: data,
  });
  if (!response.ok) throw new Error(`Supabase Storage upload failed with HTTP ${response.status}`);
  return { configured: true, path };
}

async function createSignedUrl(bucket, path, expiresIn = 300) {
  const { url, key } = storageConfig();
  if (!url || !key) return null;
  const response = await fetch(`${url}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${path.replace(/^\//, '')}`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn }),
  });
  if (!response.ok) throw new Error(`Supabase Storage signing failed with HTTP ${response.status}`);
  const payload = await response.json();
  return `${url}/storage/v1${payload.signedURL}`;
}

async function deleteObject(bucket, path) {
  const { url, key } = storageConfig();
  if (!url || !key) return false;
  const response = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucket)}`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [path] }),
  });
  return response.ok;
}

module.exports = { storageConfig, uploadObject, createSignedUrl, deleteObject };
