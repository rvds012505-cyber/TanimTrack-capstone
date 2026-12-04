const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('./node-db');

const cookieName = 'tanodbukid_session';
const secret = process.env.SESSION_SECRET;
if (!secret && process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET is required in production');
const signingSecret = secret || 'local-development-session-secret';

function sign(value) {
  return crypto.createHmac('sha256', signingSecret).update(value).digest('base64url');
}

function serializeSession(userId) {
  const value = `${userId}.${Date.now()}`;
  return `${value}.${sign(value)}`;
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((item) => item.trim().split('='))
    .filter(([key, value]) => key && value).map(([key, ...value]) => [key, decodeURIComponent(value.join('='))]));
}

function sessionCookie(userId) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${cookieName}=${serializeSession(userId)}; Path=/; HttpOnly; SameSite=Lax${secure}`;
}

function clearSessionCookie() {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${cookieName}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`;
}

async function currentUser(req) {
  const raw = parseCookies(req.headers.cookie || '')[cookieName];
  if (!raw) return null;
  const [userId, issuedAt, signature] = raw.split('.');
  const value = `${userId}.${issuedAt}`;
  if (!userId || !issuedAt || !signature) return null;
  const expected = Buffer.from(sign(value));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  if (Date.now() - Number(issuedAt) > 1000 * 60 * 60 * 24 * 7) return null;
  const result = await pool.query('SELECT id, full_name, role, preferred_language, profile_setup_completed_at FROM users WHERE id = $1 LIMIT 1', [userId]);
  return result.rows[0] || null;
}

async function authenticate(identifier, password) {
  const result = await pool.query('SELECT id, full_name, password_hash, role, profile_setup_completed_at FROM users WHERE mobile_number = $1 OR email = $2 LIMIT 1', [identifier, identifier.toLowerCase()]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return null;
  return user;
}

module.exports = { bcrypt, cookieName, sessionCookie, clearSessionCookie, currentUser, authenticate };
