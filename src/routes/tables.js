const fs = require('fs');
const path = require('path');
const express = require('express');
const db = require('../db');
const R = require('../resources');
const crud = require('../resources/crud');
const calendar = require('../services/calendar-events');
const { HttpError } = require('../http/error');
const { CERT_KEY } = require('../http/certificates');
const { need } = require('../auth');
const { sendXlsx, sendDocx, columnsOf } = require('../export');
const { UPLOAD_DIR, wrap } = require('../http/shared');

const router = express.Router();

function resource(req) {
  const r = R[req.params.name];
  if (!r) throw new HttpError(404, 'Unknown table ' + req.params.name);
  return r === R.calendar_events ? calendar.forUser(r, req.user) : r;
}
const needRes = (edit) => (req, res, next) => {
  const r = R[req.params.name];
  if (!r) return res.status(404).json({ error: 'Unknown table' });
  return need(r.module, edit)(req, res, next);
};

// generic tables
router.get('/calendar/schedule', wrap(async (req, res) => {
  res.json(await calendar.schedule(calendar.forUser(R.calendar_events, req.user), req.query.now, req.user));
}));

router.get('/r/:name', needRes(false), wrap(async (req, res) => {
  const r = resource(req);
  if (r.table === 'calendar_events') return res.json(await calendar.list(r, req.query, req.user));
  const paginate = ['ship_states', 'employees'].includes(r.table) && req.query.page !== undefined;
  res.json(await crud.list(r, req.query, paginate));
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

module.exports = router;
