const fs = require('fs');
const path = require('path');
const express = require('express');
const archiver = require('archiver');
const db = require('../db');
const { HttpError } = require('../http/error');
const { need } = require('../auth');
const { UPLOAD_DIR, wrap } = require('../http/shared');

const router = express.Router();

// certificate photos as zip, grouped by certificate type
router.get('/certs/zip', need('certificates'), wrap(async (req, res) => {
  const { kind, ship_id, transaction_id, type_id } = req.query;
  let rows, label;
  if (kind === 'ship') {
    if (!ship_id) throw new HttpError(400, 'Select a ship');
    rows = await db.q(`SELECT c.*, i.file img, ct.name type_name, ct.sort_order type_order, s.name owner FROM ship_certs c JOIN ships s ON s.id = c.ship_id
                       JOIN cert_images i ON i.ship_cert_id = c.id
                       LEFT JOIN cert_types ct ON ct.id = c.type_id WHERE c.ship_id = ? AND (? IS NULL OR c.type_id = ?)
                       ORDER BY COALESCE(ct.sort_order, 999), c.sort_order, c.id, i.sort_order, i.id`, [ship_id, type_id || null, type_id || null]);
    label = `ship_certificates_${(await db.one('SELECT name FROM ships WHERE id = ?', [ship_id]))?.name || ship_id}`;
  } else if (kind === 'marine') {
    if (!ship_id && !transaction_id) throw new HttpError(400, 'Select a ship or a transaction');
    const who = transaction_id ? 'c.employee_id IN (SELECT employee_id FROM transaction_crew WHERE transaction_id = ?)' : 'e.ship_id = ?';
    rows = await db.q(`SELECT c.*, i.file img, ct.name type_name, ct.sort_order type_order, e.name owner FROM marine_certs c JOIN employees e ON e.id = c.employee_id
                       JOIN cert_images i ON i.marine_cert_id = c.id
                       LEFT JOIN cert_types ct ON ct.id = c.type_id WHERE ${who} AND (? IS NULL OR c.type_id = ?)
                       ORDER BY COALESCE(ct.sort_order, 999), e.name, c.sort_order, c.id, i.sort_order, i.id`, [transaction_id || ship_id, type_id || null, type_id || null]);
    label = transaction_id ? `marine_certificates_sailing_${(await db.one('SELECT sailing_no FROM transactions WHERE id = ?', [transaction_id]))?.sailing_no || transaction_id}`
      : `marine_certificates_${(await db.one('SELECT name FROM ships WHERE id = ?', [ship_id]))?.name || ship_id}`;
  } else throw new HttpError(400, 'kind must be ship or marine');
  if (!rows.length) throw new HttpError(404, 'No certificate images found for this selection');
  const clean = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, '_').trim();
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${clean(label).replace(/\s+/g, '_')}.zip"`);
  const zip = archiver('zip', { zlib: { level: 6 } });
  zip.on('error', (e) => { console.error(e); res.destroy(e); });
  zip.pipe(res);
  const used = new Set();
  for (const c of rows) {
    const file = path.join(UPLOAD_DIR, c.img);
    if (!fs.existsSync(file)) continue;
    const folder = `${String(c.type_order ?? 999).padStart(2, '0')}_${clean(c.type_name || 'Other')}`;
    let name = `${folder}/${clean(c.owner)}_${clean(c.name || c.number || c.id)}${c.expire_date ? '_exp' + c.expire_date : ''}${path.extname(c.img)}`;
    const base = name;
    for (let i = 2; used.has(name); i++) name = base.replace(/(\.\w+)?$/, `_${i}$1`);
    used.add(name);
    zip.file(file, { name });
  }
  await zip.finalize();
}));

module.exports = router;
