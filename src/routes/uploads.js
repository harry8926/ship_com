const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const db = require('../db');
const { HttpError } = require('../http/error');
const { CERT_KEY } = require('../http/certificates');
const { need } = require('../auth');
const { UPLOAD_DIR, wrap } = require('../http/shared');

const router = express.Router();

// photos (employees, users, certificates)
// kind (= table and upload folder) -> module whose edit right is needed
const PHOTO = { employees: 'employees', users: 'users' };
// kinds that take images only (certificates also take PDF)
const IMAGE_ONLY = ['employees', 'users'];
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { const d = path.join(UPLOAD_DIR, req.params.kind); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (req, file, cb) => {
      if (req.params.kind === 'users') return cb(null, `${req.params.id}_${Date.now()}.${file.mimetype.split('/')[1]}`);
      cb(null, `${req.params.id}_${Date.now()}${(path.extname(file.originalname) || '.jpg').toLowerCase().replace(/[^.a-z0-9]/g, '')}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const pdfOk = !IMAGE_ONLY.includes(req.params.kind);
    const ok = /^image\/(jpeg|png|gif|webp|bmp)$/.test(file.mimetype) || (pdfOk && file.mimetype === 'application/pdf');
    cb(ok ? null : new HttpError(400, 'Only image files' + (pdfOk ? ' or PDF' : '') + ' can be uploaded'), ok);
  },
});
function photoAuth(req, res, next) {
  const { kind, id } = req.params;
  if (!Object.hasOwn(PHOTO, kind) || !/^[1-9]\d*$/.test(id)) return res.status(404).json({ error: 'Unknown profile' });
  if (kind === 'users' && Number(id) === req.user.id) return next();
  return need(PHOTO[kind], true)(req, res, next);
}

// An avatar overrides the saved photo. Selecting the photo again clears the override.
router.put('/photo/:kind/:id', photoAuth, express.json(), wrap(async (req, res) => {
  const { avatar } = req.body;
  if (req.params.kind !== 'users' || !['male', 'female', null].includes(avatar))
    throw new HttpError(400, 'Choose a valid user avatar');
  const result = await db.q('UPDATE users SET avatar = ? WHERE id = ?', [avatar, req.params.id]);
  if (!result.affectedRows) throw new HttpError(404, 'User not found');
  res.json({ avatar });
}));

router.post('/photo/:kind/:id', photoAuth, upload.single('photo'), wrap(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'No file');
  const table = req.params.kind;
  const row = await db.one(`SELECT id, photo FROM ${table} WHERE id = ?`, [req.params.id]);
  const rel = `${table}/${req.file.filename}`;
  if (!row) { fs.rm(req.file.path, () => {}); throw new HttpError(404, 'Save the row first, then upload the photo'); }
  if (table === 'users') await db.q('UPDATE users SET photo = ?, avatar = NULL WHERE id = ?', [rel, row.id]);
  else await db.q('UPDATE employees SET photo = ? WHERE id = ?', [rel, row.id]);
  if (row.photo) fs.rm(path.join(UPLOAD_DIR, row.photo), () => {});
  res.json({ ok: true, photo: rel });
}));
router.delete('/photo/:kind/:id', photoAuth, wrap(async (req, res) => {
  const table = req.params.kind;
  const row = await db.one(`SELECT photo FROM ${table} WHERE id = ?`, [req.params.id]);
  if (row && row.photo) { await db.q(`UPDATE ${table} SET photo = NULL WHERE id = ?`, [req.params.id]); fs.rm(path.join(UPLOAD_DIR, row.photo), () => {}); }
  res.json({ ok: true });
}));

// certificate images (several per certificate)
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
  if (!row) { files.forEach((f) => fs.rm(f.path, () => {})); throw new HttpError(404, 'Save the certificate first, then upload images'); }
  if (!files.length) throw new HttpError(400, 'No file');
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

module.exports = router;
