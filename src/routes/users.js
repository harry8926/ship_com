const fs = require('fs');
const path = require('path');
const express = require('express');
const db = require('../db');
const license = require('../auth/license');
const { HttpError } = require('../http/error');
const { ASSIGNABLE_MODULES, need } = require('../auth');
const { hashPassword, verifyPassword } = require('../auth/credentials');
const { UPLOAD_DIR, wrap } = require('../http/shared');

const router = express.Router();

// per-user preferences (e.g. map viewport)
router.get('/prefs/:k', wrap(async (req, res) => {
  const r = (await db.one('SELECT v FROM app_settings WHERE user_id = ? AND k = ?', [req.user.id, req.params.k]))
    || (await db.one('SELECT v FROM app_settings WHERE user_id = 0 AND k = ?', [req.params.k]));
  res.json(r ? JSON.parse(r.v) : null);
}));
router.put('/prefs/:k', express.json(), wrap(async (req, res) => {
  if (req.params.k === 'session_secret') throw new HttpError(400, 'reserved');
  const uid = req.query.global === '1' && req.user.is_admin ? 0 : req.user.id;
  await db.q('REPLACE INTO app_settings (user_id, k, v) VALUES (?,?,?)', [uid, req.params.k, JSON.stringify(req.body)]);
  res.json({ ok: true });
}));

// users and privileges
router.get('/users', need('users'), wrap(async (req, res) => {
  const users = await db.q('SELECT id, username, full_name, is_admin, active, note, photo, avatar, created_at FROM users ORDER BY username');
  const privs = await db.q('SELECT user_id, module, can_view, can_edit FROM privileges');
  users.forEach((u) => { u.privileges = privs.filter((p) => p.user_id === u.id); });
  res.json(users);
}));

router.put('/users', need('users', true), express.json(), wrap(async (req, res) => {
  const { rows = [], deleted = [] } = req.body;
  const del = deleted.map(Number).filter(Boolean);
  if (del.includes(req.user.id)) throw new HttpError(400, 'You cannot delete your own user');
  // photo files of deleted users are removed once the deletion is stored
  const oldPhotos = del.length
    ? (await db.q('SELECT photo FROM users WHERE id IN (?) AND photo IS NOT NULL', [del])).map((u) => u.photo)
    : [];
  await db.tx(async (c) => {
    for (const id of del) await c.query('DELETE FROM users WHERE id = ?', [id]);
    for (const [i, u] of rows.entries()) {
      const username = String(u.username || '').trim();
      if (!/^[\w.@-]{2,50}$/.test(username)) throw new HttpError(400, `Row ${i + 1}: user name must be 2–50 letters, digits or . _ @ -`);
      const vals = [username, u.full_name || null, u.is_admin ? 1 : 0, u.active === 0 || u.active === false ? 0 : 1, u.note || null];
      let id = u.id;
      if (id) {
        if (Number(id) === req.user.id && (!vals[2] || !vals[3])) throw new HttpError(400, 'You cannot remove admin rights from, or deactivate, your own user');
        await c.query('UPDATE users SET username=?, full_name=?, is_admin=?, active=?, note=? WHERE id=?', [...vals, id]);
      } else {
        if (!u.password) throw new HttpError(400, `Row ${i + 1}: a new user needs a password`);
        const avatar = ['male', 'female'].includes(u.avatar) ? u.avatar : null;
        const [r] = await c.query('INSERT INTO users (username, full_name, is_admin, active, note, pass_hash, avatar) VALUES (?,?,?,?,?,?,?)',
          [...vals, hashPassword(u.password), avatar]);
        id = r.insertId;
      }
      if (u.password) {
        if (String(u.password).length < 6) throw new HttpError(400, `Row ${i + 1}: password must have at least 6 characters`);
        await c.query('UPDATE users SET pass_hash = ? WHERE id = ?', [hashPassword(u.password), id]);
      }
      if (Array.isArray(u.privileges)) {
        await c.query('DELETE FROM privileges WHERE user_id = ?', [id]);
        for (const p of u.privileges) {
          if (!ASSIGNABLE_MODULES.some(([m]) => m === p.module)) continue;
          if (p.can_view || p.can_edit) await c.query('INSERT INTO privileges (user_id, module, can_view, can_edit) VALUES (?,?,?,?)', [id, p.module, p.can_view || p.can_edit ? 1 : 0, p.can_edit ? 1 : 0]);
        }
      }
    }
    const max = license.maxUsers();
    if (max) {
      const [[{ a }]] = await c.query('SELECT COUNT(*) a FROM users WHERE active = 1');
      if (a > max) throw new HttpError(400, `The license allows ${max} active users (now ${a}). Deactivate a user or get a license for more users.`);
    }
    const [[{ n }]] = await c.query('SELECT COUNT(*) n FROM users WHERE is_admin = 1 AND active = 1');
    if (!n) throw new HttpError(400, 'At least one active admin user must remain');
  }).catch((e) => { if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'User name already exists'); throw e; });
  oldPhotos.forEach((p) => fs.rm(path.join(UPLOAD_DIR, p), () => {}));
  res.json({ ok: true });
}));

router.put('/me/password', express.json(), wrap(async (req, res) => {
  const u = await db.one('SELECT pass_hash FROM users WHERE id = ?', [req.user.id]);
  if (!verifyPassword(req.body.old || '', u.pass_hash)) throw new HttpError(400, 'Current password is wrong');
  if (String(req.body.new || '').length < 6) throw new HttpError(400, 'New password must have at least 6 characters');
  await db.q('UPDATE users SET pass_hash = ? WHERE id = ?', [hashPassword(req.body.new), req.user.id]);
  res.json({ ok: true });
}));

module.exports = router;
