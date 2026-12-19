// Generic table API, lookups, uploads, preferences, users.
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const db = require('../db');
const license = require('../license');
const R = require('../resources');
const crud = require('../crud');
const calendar = require('../calendar-events');
const { sendXlsx, sendDocx, columnsOf } = require('../export');
const { ASSIGNABLE_MODULES, need, can } = require('../auth');
const { hashPassword } = require('../auth-util');

const router = express.Router();
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads'));
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function resource(req) {
  const r = R[req.params.name];
  if (!r) throw new crud.HttpError(404, 'Unknown table ' + req.params.name);
  return r === R.calendar_events ? calendar.forUser(r, req.user) : r;
}
const needRes = (edit) => (req, res, next) => {
  const r = R[req.params.name];
  if (!r) return res.status(404).json({ error: 'Unknown table' });
  return need(r.module, edit)(req, res, next);
};

router.get('/me', (req, res) => res.json({ user: req.user, modules: ASSIGNABLE_MODULES }));

// small master lists used by drop-downs on every page
router.get('/lookups', wrap(async (req, res) => {
  const [ships, roles, settlement, business, subject, feeTypes, certTypes, locations, employees, transactions, departments, specItems] = await Promise.all([
    db.q('SELECT id, name, imo, map_color FROM ships ORDER BY sort_order, id'),
    db.q('SELECT id, name, monthly_salary FROM marine_roles ORDER BY sort_order, id'),
    db.q('SELECT id, code, name FROM settlement_modes ORDER BY sort_order, id'),
    db.q('SELECT id, code, name FROM business_modes ORDER BY sort_order, id'),
    db.q('SELECT id, code, name FROM subject_modes ORDER BY sort_order, id'),
    db.q('SELECT id, code, name FROM fee_types ORDER BY sort_order, id'),
    db.q('SELECT id, kind, name, sort_order FROM cert_types ORDER BY kind, sort_order, id'),
    db.q("SELECT id, name, kind, ship_id FROM locations ORDER BY kind DESC, name"),
    db.q('SELECT id, name, role_id, ship_id, visible, department_id FROM employees ORDER BY name'),
    db.q('SELECT id, ship_id, year, sailing_no, status, begin_date, end_date FROM transactions ORDER BY year DESC, begin_date DESC, id DESC'),
    db.q('SELECT id, code, name FROM departments ORDER BY sort_order, name'),
    db.q('SELECT id, abbrev, name, unit, kind, grp FROM spec_items ORDER BY sort_order, id'),
  ]);
  res.json({ ships, roles, settlement, business, subject, feeTypes, certTypes, locations, employees, transactions, departments, specItems });
}));

router.put('/settings/ship-colors/:id', need('settings', true), express.json(), wrap(async (req, res) => {
  const color = req.body?.color;
  if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) throw new crud.HttpError(400, 'Choose a valid ship color.');
  const result = await db.q('UPDATE ships SET map_color = ? WHERE id = ?', [color.toLowerCase(), req.params.id]);
  if (!result.affectedRows) throw new crud.HttpError(404, 'Ship not found.');
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- generic tables
router.get('/calendar/schedule', wrap(async (req, res) => {
  res.json(await calendar.schedule(calendar.forUser(R.calendar_events, req.user), req.query.now, req.user));
}));

router.get('/r/:name', needRes(false), wrap(async (req, res) => {
  const r = resource(req);
  res.json(await (r.table === 'calendar_events' ? calendar.list(r, req.query, req.user) : crud.list(r, req.query)));
}));

router.put('/r/:name', needRes(true), express.json({ limit: '10mb' }), wrap(async (req, res) => {
  const r = resource(req);
  let photos = [];
  if (r.cols.photo && Array.isArray(req.body.deleted) && req.body.deleted.length) {
    const ids = [req.body.deleted.map(Number)];
    photos = (await db.q(`SELECT photo FROM ${r.table} WHERE id IN (?)`, ids)).map((x) => x.photo).filter(Boolean);
    if (CERT_KEY[r.table]) photos.push(...(await db.q(`SELECT file FROM cert_images WHERE ${CERT_KEY[r.table]} IN (?)`, ids)).map((x) => x.file));
    photos = [...new Set(photos)];
  }
  const out = await crud.save(r, req.body);
  photos.forEach((p) => fs.rm(path.join(UPLOAD_DIR, p), () => {}));
  // new goods typed on the Materials / Sailing pages go into the goods catalogue
  if (db.GOODS_SOURCES[r.table]) await db.syncGoods(r.table, out.ids).catch((e) => console.error('goods sync:', e.message));
  res.json(out);
}));

router.get('/r/:name/export', needRes(false), wrap(async (req, res) => {
  const r = resource(req);
  let rows = await crud.list(r, req.query);
  const only = req.query.cols ? String(req.query.cols).split(',') : null;
  let columns = columnsOf(r, only);
  if (r.exportExtra) ({ columns, rows } = await r.exportExtra(columns, rows, db));
  const info = [];
  let metadata;
  if (r.parent === 'transaction_id') {
    const t = await db.one('SELECT t.*, s.name ship FROM transactions t JOIN ships s ON s.id = t.ship_id WHERE t.id = ?', [req.query.transaction_id]);
    metadata = t;
    if (t) info.push(`Ship: ${t.ship}   Sailing no.: ${t.sailing_no}   Year: ${t.year}`, `Period: ${t.begin_date || ''} – ${t.end_date || ''}   ${t.origin || ''} → ${t.destination || ''}`);
  }
  const filt = Object.entries(req.query).filter(([k, v]) => v !== '' && r.filters && r.filters[k]).map(([k, v]) => `${k}=${v}`);
  if (filt.length) info.push('Search: ' + filt.join(', '));
  const title = req.query.title || r.title;
  const send = req.query.fmt === 'docx' ? sendDocx : sendXlsx;
  await send(res, { title, info, metadata, columns, rows, filename: title });
}));

// ---------------------------------------------------------------- goods suggestions
// the goods most like the typed text (name, standard or price), for the name cells of Materials and Sailing.
// Every word must match the name, the standard or the beginning of the price.
const canGoods = (req, res, next) =>
  ['goods', 'materials', 'sailing'].some((m) => can(req.user, m)) ? next() : res.status(403).json({ error: 'No privilege' });

router.get('/goods/search', canGoods, wrap(async (req, res) => {
  const text = String(req.query.q || '').trim().slice(0, 100);
  const limit = Math.min(Math.max(Number(req.query.limit) || 5, 1), 20);
  const words = text.split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return res.json([]);

  const where = [];
  const params = [];
  for (const w of words) {
    const price = w.replace(/,/g, '');
    where.push("(g.name LIKE ? OR g.standard LIKE ? OR CAST(g.price AS CHAR) LIKE ?)");
    params.push(`%${w}%`, `%${w}%`, `${price}%`);
  }
  // best first: same name, name starting with the text, name containing it, then standard
  const rank = `(g.name = ?) * 100 + (g.name LIKE ?) * 50 + (g.name LIKE ?) * 20 + (g.standard LIKE ?) * 10`;
  const rows = await db.q(
    `SELECT g.id, g.name, g.standard, g.unit, g.price, c.name category
     FROM goods g LEFT JOIN goods_categories c ON c.id = g.category_id
     WHERE ${where.join(' AND ')}
     ORDER BY ${rank} DESC, g.name, g.standard
     LIMIT ${limit}`,
    [...params, text, `${text}%`, `%${text}%`, `%${text}%`],
  );
  res.json(rows);
}));

// ---------------------------------------------------------------- photos (employees, users, certificates)
// kind (= table and upload folder) -> module whose edit right is needed
const PHOTO = { employees: 'employees', users: 'users' };
// kinds that take images only (certificates also take PDF)
const IMAGE_ONLY = ['employees', 'users'];
const CERT_KEY = { ship_certs: 'ship_cert_id', marine_certs: 'marine_cert_id' };
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { const d = path.join(UPLOAD_DIR, req.params.kind); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (req, file, cb) => cb(null, `${req.params.id}_${Date.now()}${(path.extname(file.originalname) || '.jpg').toLowerCase().replace(/[^.a-z0-9]/g, '')}`),
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const pdfOk = !IMAGE_ONLY.includes(req.params.kind);
    const ok = /^image\/(jpeg|png|gif|webp|bmp)$/.test(file.mimetype) || (pdfOk && file.mimetype === 'application/pdf');
    cb(ok ? null : new crud.HttpError(400, 'Only image files' + (pdfOk ? ' or PDF' : '') + ' can be uploaded'), ok);
  },
});
const photoAuth = (req, res, next) => (PHOTO[req.params.kind] ? need(PHOTO[req.params.kind], true)(req, res, next) : res.status(404).json({ error: 'unknown' }));

router.post('/photo/:kind/:id', photoAuth, upload.single('photo'), wrap(async (req, res) => {
  if (!req.file) throw new crud.HttpError(400, 'No file');
  const table = req.params.kind;
  const row = await db.one(`SELECT id, photo FROM ${table} WHERE id = ?`, [req.params.id]);
  const rel = `${table}/${req.file.filename}`;
  if (!row) { fs.rm(req.file.path, () => {}); throw new crud.HttpError(404, 'Save the row first, then upload the photo'); }
  await db.q(`UPDATE ${table} SET photo = ? WHERE id = ?`, [rel, row.id]);
  if (row.photo) fs.rm(path.join(UPLOAD_DIR, row.photo), () => {});
  res.json({ ok: true, photo: rel });
}));
router.delete('/photo/:kind/:id', photoAuth, wrap(async (req, res) => {
  const table = req.params.kind;
  const row = await db.one(`SELECT photo FROM ${table} WHERE id = ?`, [req.params.id]);
  if (row && row.photo) { await db.q(`UPDATE ${table} SET photo = NULL WHERE id = ?`, [req.params.id]); fs.rm(path.join(UPLOAD_DIR, row.photo), () => {}); }
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- certificate images (several per certificate)
const certAuth = (edit) => (req, res, next) => (CERT_KEY[req.params.kind] ? need('certificates', edit)(req, res, next) : res.status(404).json({ error: 'unknown' }));
const certImages = (kind, id) => db.q(`SELECT id, file, orig_name, sort_order FROM cert_images WHERE ${CERT_KEY[kind]} = ? ORDER BY sort_order, id`, [id]);
async function refreshCover(kind, id) {
  const first = (await certImages(kind, id))[0];
  await db.q(`UPDATE ${kind} SET photo = ? WHERE id = ?`, [first ? first.file : null, id]);
}
router.get('/cert-images/:kind/:id', certAuth(false), wrap(async (req, res) => res.json(await certImages(req.params.kind, req.params.id))));

router.post('/cert-images/:kind/:id', certAuth(true), upload.array('files', 30), wrap(async (req, res) => {
  const { kind, id } = req.params;
  const files = req.files || [];
  const row = await db.one(`SELECT id FROM ${kind} WHERE id = ?`, [id]);
  if (!row) { files.forEach((f) => fs.rm(f.path, () => {})); throw new crud.HttpError(404, 'Save the certificate first, then upload images'); }
  if (!files.length) throw new crud.HttpError(400, 'No file');
  const { mx } = await db.one(`SELECT COALESCE(MAX(sort_order), -1) mx FROM cert_images WHERE ${CERT_KEY[kind]} = ?`, [id]);
  for (const [i, f] of files.entries()) {
    await db.q(`INSERT INTO cert_images (${CERT_KEY[kind]}, file, orig_name, sort_order) VALUES (?,?,?,?)`,
      [id, `${kind}/${f.filename}`, Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 250), mx + 1 + i]);
  }
  await refreshCover(kind, id);
  res.json(await certImages(kind, id));
}));

// new order of the images: the first one is the cover shown in tiles and tables
router.put('/cert-images/:kind/:id/order', certAuth(true), express.json(), wrap(async (req, res) => {
  const { kind, id } = req.params;
  const ids = (req.body.ids || []).map(Number);
  for (const [i, imgId] of ids.entries()) await db.q(`UPDATE cert_images SET sort_order = ? WHERE id = ? AND ${CERT_KEY[kind]} = ?`, [i, imgId, id]);
  await refreshCover(kind, id);
  res.json(await certImages(kind, id));
}));

router.delete('/cert-images/:kind/:id/:imgId', certAuth(true), wrap(async (req, res) => {
  const { kind, id, imgId } = req.params;
  const img = await db.one(`SELECT file FROM cert_images WHERE id = ? AND ${CERT_KEY[kind]} = ?`, [imgId, id]);
  if (img) {
    await db.q('DELETE FROM cert_images WHERE id = ?', [imgId]);
    fs.rm(path.join(UPLOAD_DIR, img.file), () => {});
  }
  await refreshCover(kind, id);
  res.json(await certImages(kind, id));
}));

// ---------------------------------------------------------------- per-user preferences (e.g. map viewport)
router.get('/prefs/:k', wrap(async (req, res) => {
  const r = (await db.one('SELECT v FROM app_settings WHERE user_id = ? AND k = ?', [req.user.id, req.params.k]))
    || (await db.one('SELECT v FROM app_settings WHERE user_id = 0 AND k = ?', [req.params.k]));
  res.json(r ? JSON.parse(r.v) : null);
}));
router.put('/prefs/:k', express.json(), wrap(async (req, res) => {
  if (req.params.k === 'session_secret') throw new crud.HttpError(400, 'reserved');
  const uid = req.query.global === '1' && req.user.is_admin ? 0 : req.user.id;
  await db.q('REPLACE INTO app_settings (user_id, k, v) VALUES (?,?,?)', [uid, req.params.k, JSON.stringify(req.body)]);
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- users and privileges
router.get('/users', need('users'), wrap(async (req, res) => {
  const users = await db.q('SELECT id, username, full_name, is_admin, active, note, photo, created_at FROM users ORDER BY username');
  const privs = await db.q('SELECT user_id, module, can_view, can_edit FROM privileges');
  users.forEach((u) => { u.privileges = privs.filter((p) => p.user_id === u.id); });
  res.json(users);
}));

router.put('/users', need('users', true), express.json(), wrap(async (req, res) => {
  const { rows = [], deleted = [] } = req.body;
  const del = deleted.map(Number).filter(Boolean);
  if (del.includes(req.user.id)) throw new crud.HttpError(400, 'You cannot delete your own user');
  // photo files of deleted users are removed once the deletion is stored
  const oldPhotos = del.length
    ? (await db.q('SELECT photo FROM users WHERE id IN (?) AND photo IS NOT NULL', [del])).map((u) => u.photo)
    : [];
  await db.tx(async (c) => {
    for (const id of del) await c.query('DELETE FROM users WHERE id = ?', [id]);
    for (const [i, u] of rows.entries()) {
      const username = String(u.username || '').trim();
      if (!/^[\w.@-]{2,50}$/.test(username)) throw new crud.HttpError(400, `Row ${i + 1}: user name must be 2–50 letters, digits or . _ @ -`);
      const vals = [username, u.full_name || null, u.is_admin ? 1 : 0, u.active === 0 || u.active === false ? 0 : 1, u.note || null];
      let id = u.id;
      if (id) {
        if (Number(id) === req.user.id && (!vals[2] || !vals[3])) throw new crud.HttpError(400, 'You cannot remove admin rights from, or deactivate, your own user');
        await c.query('UPDATE users SET username=?, full_name=?, is_admin=?, active=?, note=? WHERE id=?', [...vals, id]);
      } else {
        if (!u.password) throw new crud.HttpError(400, `Row ${i + 1}: a new user needs a password`);
        const [r] = await c.query('INSERT INTO users (username, full_name, is_admin, active, note, pass_hash) VALUES (?,?,?,?,?,?)', [...vals, hashPassword(u.password)]);
        id = r.insertId;
      }
      if (u.password) {
        if (String(u.password).length < 6) throw new crud.HttpError(400, `Row ${i + 1}: password must have at least 6 characters`);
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
      if (a > max) throw new crud.HttpError(400, `The license allows ${max} active users (now ${a}). Deactivate a user or get a license for more users.`);
    }
    const [[{ n }]] = await c.query('SELECT COUNT(*) n FROM users WHERE is_admin = 1 AND active = 1');
    if (!n) throw new crud.HttpError(400, 'At least one active admin user must remain');
  }).catch((e) => { if (e.code === 'ER_DUP_ENTRY') throw new crud.HttpError(409, 'User name already exists'); throw e; });
  oldPhotos.forEach((p) => fs.rm(path.join(UPLOAD_DIR, p), () => {}));
  res.json({ ok: true });
}));

router.put('/me/password', express.json(), wrap(async (req, res) => {
  const { verifyPassword } = require('../auth-util');
  const u = await db.one('SELECT pass_hash FROM users WHERE id = ?', [req.user.id]);
  if (!verifyPassword(req.body.old || '', u.pass_hash)) throw new crud.HttpError(400, 'Current password is wrong');
  if (String(req.body.new || '').length < 6) throw new crud.HttpError(400, 'New password must have at least 6 characters');
  await db.q('UPDATE users SET pass_hash = ? WHERE id = ?', [hashPassword(req.body.new), req.user.id]);
  res.json({ ok: true });
}));

module.exports = { router, UPLOAD_DIR, wrap, can };
