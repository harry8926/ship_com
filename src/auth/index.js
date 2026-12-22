// Login, sessions and per-module privileges.
const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const { verifyPassword, sign, unsign } = require('./credentials');

const MODULES = [
  ['dashboard', 'Dashboard'], ['employees', 'Employees'], ['sailing', 'Sailing'], ['certificates', 'Certificates'],
  ['fees', 'Fees'], ['tax', 'Tax'], ['materials', 'Materials'], ['oil', 'Oil consumption'], ['ships', 'Ship states'],
  ['calendar', 'Calendar'], ['goods', 'Goods & categories'],
  ['settings', 'Settings'], ['users', 'Users'],
  ['backup', 'Backup', { adminOnly: true }],
];
const ASSIGNABLE_MODULES = MODULES.filter(([, , options]) => !options?.adminOnly);
const COOKIE = 'sid';
const TTL = 12 * 3600 * 1000;
let secret;

async function loadSecret() {
  if (process.env.SESSION_SECRET) { secret = process.env.SESSION_SECRET; return; }
  const row = await db.one("SELECT v FROM app_settings WHERE user_id = 0 AND k = 'session_secret'");
  if (row) { secret = row.v; return; }
  secret = crypto.randomBytes(32).toString('hex');
  await db.q("INSERT INTO app_settings (user_id, k, v) VALUES (0, 'session_secret', ?)", [secret]);
}

function readCookie(req, name) {
  const m = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}

async function loadUser(id) {
  const u = await db.one('SELECT id, username, full_name, is_admin, active, photo, avatar FROM users WHERE id = ?', [id]);
  if (!u || !u.active) return null;
  const perms = {};
  if (u.is_admin) MODULES.forEach(([m]) => (perms[m] = { view: true, edit: true }));
  else (await db.q('SELECT module, can_view, can_edit FROM privileges WHERE user_id = ?', [id]))
    .filter((p) => ASSIGNABLE_MODULES.some(([m]) => m === p.module))
    .forEach((p) => (perms[p.module] = { view: !!(p.can_view || p.can_edit), edit: !!p.can_edit }));
  perms.dashboard = perms.dashboard || { view: true, edit: false };
  perms.mail = { view: true, edit: true }; // every user has a mailbox
  return { ...u, perms };
}

// the logged-in user or null, without answering (for public routes such as /api/license)
async function optionalUser(req) {
  const p = unsign(readCookie(req, COOKIE), secret);
  return (p && (await loadUser(p.uid).catch(() => null))) || null;
}

// attaches req.user, or answers 401 for /api calls and redirects pages to the login page
async function authenticate(req, res, next) {
  const p = unsign(readCookie(req, COOKIE), secret);
  const user = p && (await loadUser(p.uid).catch(() => null));
  if (user) { req.user = user; return next(); }
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Please log in' });
  return res.redirect('/login.html');
}

const can = (user, module, edit) => !!(user && user.perms[module] && (edit ? user.perms[module].edit : user.perms[module].view));

function need(module, edit = false) {
  return (req, res, next) => (can(req.user, module, edit) ? next()
    : res.status(403).json({ error: `No ${edit ? 'edit' : 'view'} privilege for ${module}` }));
}

const router = express.Router();
const attempts = new Map();
router.post('/login', express.json(), async (req, res) => {
  const ip = req.ip;
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60 * 1000) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 10) return res.status(429).json({ error: 'Too many attempts, try again in 15 minutes' });
  const { username, password } = req.body || {};
  const u = await db.one('SELECT id, pass_hash, active FROM users WHERE username = ?', [String(username || '')]);
  if (!u || !u.active || !verifyPassword(password, u.pass_hash)) {
    a.n++; attempts.set(ip, a);
    return res.status(401).json({ error: 'Wrong user name or password' });
  }
  attempts.delete(ip);
  const token = sign({ uid: u.id, exp: Date.now() + TTL }, secret);
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${TTL / 1000}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`);
  res.json({ ok: true });
});
router.post('/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

module.exports = { optionalUser, MODULES, ASSIGNABLE_MODULES, loadSecret, authenticate, need, can, router };
