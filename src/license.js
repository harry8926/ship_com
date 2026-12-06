// Server licence. Two ways to use the server:
//   - a licence key (from the keygen), stored in app_settings and checked at start, every hour and when entered;
//   - Free mode: a trial of edition.trialDays days from the day it was started (only if the build offers it).
// Otherwise every page leads to /license.html and the API answers 402.
// Development: `npm run dev` (--dev) needs no licence, but only from the source tree (edition.dev; builds write false).
'use strict';
const express = require('express');
const db = require('./db');
const L = require('../license/license');
const PUBLIC_KEY = require('../license/public-key');
const EDITION = require('../license/edition');

const PRODUCT = 'server';
const DEV = EDITION.dev === true && process.argv.includes('--dev');
const DAY = 86400000;
let state = { ok: false, mode: 'none', error: 'No license key has been entered yet', license: null, daysLeft: null };

const setting = async (k) => { const r = await db.one('SELECT v FROM app_settings WHERE user_id = 0 AND k = ?', [k]); return r ? r.v : null; };
const save = (k, v) => db.q('INSERT INTO app_settings (user_id, k, v) VALUES (0, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]);

function checkKey(key) { return key ? L.verify(key, PUBLIC_KEY, { product: PRODUCT }) : { ok: false, error: 'No license key has been entered yet' }; }
function trialState(start) {
  if (!EDITION.freeMode || !start) return null;
  const left = EDITION.trialDays - Math.floor((Date.parse(L.today() + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / DAY);
  return left > 0 ? { ok: true, mode: 'trial', daysLeft: left, start }
    : { ok: false, mode: 'none', error: `The ${EDITION.trialDays}-day free mode ended. Enter a license key to continue.`, start, daysLeft: 0 };
}

async function load() {
  const [key, start] = await Promise.all([setting('license_key'), setting('trial_start')]);
  const k = checkKey(key);
  if (k.ok) state = { ...k, mode: 'license' };
  else state = trialState(start) || { ...k, mode: 'none' };
  state.trialStart = start;
  // development without a key (a real key or Free mode, if present, is still shown as such)
  if (DEV && !state.ok) state = { ok: true, mode: 'dev', error: null, license: null, daysLeft: null, trialStart: start };
  if (state.mode === 'license') console.log(`License: ${state.license.c}${state.license.e ? ', valid until ' + state.license.e : ''}`);
  else if (state.mode === 'trial') console.log(`Free mode: ${state.daysLeft} days left`);
  else if (state.mode === 'dev') console.log('License: development mode (--dev) – no licence needed');
  else console.warn(`License: ${state.error} – open /license.html (machine id ${L.machineId()})`);
  return state;
}
function start() {
  setInterval(() => load().catch(() => {}), 3600 * 1000).unref();
  return load();
}

const ok = () => state.ok;
const maxUsers = () => (state.mode === 'license' && state.license.u) || 0;

// what the licence page and the banner show
function info(user) {
  const l = state.mode === 'license' ? state.license : {};
  return {
    licensed: state.ok, mode: state.mode, error: state.ok ? null : state.error, machine_id: L.machineId(), product: L.PRODUCTS[PRODUCT],
    customer: l.c || null, expires: l.e || null, days_left: state.ok ? state.daysLeft : null, max_users: state.mode === 'license' ? l.u || 0 : null, license_id: l.id || null,
    free_mode: EDITION.freeMode, trial_days: EDITION.trialDays,
    trial_available: EDITION.freeMode && !state.trialStart, trial_start: state.trialStart || null,
    // a valid licence may be replaced by an administrator only; during Free mode anybody may enter a key
    can_change: state.mode !== 'license' || !!(user && user.is_admin),
  };
}

// /api/license: public (it is needed before anyone can log in); the auth module gives the optional user
function router(optionalUser) {
  const r = express.Router();
  r.get('/license', async (req, res) => res.json(info(await optionalUser(req))));
  r.post('/license', express.json({ limit: '8kb' }), async (req, res) => {
    const user = await optionalUser(req);
    if (state.mode === 'license' && !(user && user.is_admin)) return res.status(403).json({ error: 'Only an administrator can change a valid license' });
    const key = String((req.body && req.body.key) || '').replace(/\s+/g, '');
    const v = checkKey(key);
    if (!v.ok) return res.status(400).json({ error: v.error });
    if (v.license.u) {
      const { n } = await db.one('SELECT COUNT(*) n FROM users WHERE active = 1');
      if (n > v.license.u) return res.status(400).json({ error: `This key allows ${v.license.u} active users, but ${n} are active. Deactivate users first.` });
    }
    await save('license_key', key);
    console.log(`License entered: ${v.license.c} (${v.license.id})`);
    await load();
    res.json(info(user));
  });
  // start Free mode (once per installation)
  r.post('/license/trial', async (req, res) => {
    if (!EDITION.freeMode) return res.status(400).json({ error: 'This edition has no free mode. Enter a license key.' });
    if (state.mode === 'license') return res.status(400).json({ error: 'A license key is already active' });
    if (!(await setting('trial_start'))) { await save('trial_start', L.today()); console.log('Free mode started'); }
    await load();
    res.json(info(await optionalUser(req)));
  });
  return r;
}

// pages go to the licence page, the API answers 402, until a key is entered or Free mode runs
const OPEN = new Set(['/license.html', '/js/license.js', '/js/theme.js', '/favicon.svg']);
function gate(req, res, next) {
  if (state.ok || OPEN.has(req.path) || req.path.startsWith('/css/')) return next();
  if (req.path.startsWith('/api/')) return res.status(402).json({ error: 'No valid license: ' + state.error, license: true });
  return res.redirect('/license.html');
}

module.exports = { start, load, ok, maxUsers, info, router, gate };
