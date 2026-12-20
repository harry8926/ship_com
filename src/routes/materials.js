const express = require('express');
const db = require('../db');
const materialLedger = require('../services/material-ledger');
const { HttpError } = require('../http/error');
const { need } = require('../auth');
const { sendXlsx } = require('../export');
const { wrap } = require('../http/shared');

const router = express.Router();

// materials stock
router.get('/materials/currencies', need('materials'), (_req, res) => res.json(materialLedger.CURRENCIES));
router.get('/materials/wallet/movements', need('materials'), wrap(async (req, res) => {
  if (!['in', 'out'].includes(req.query.direction)) throw new HttpError(400, 'Select In or Out.');
  res.json(await materialLedger.candidates(req.query.direction === 'in' ? 'out' : 'buy'));
}));
router.get('/materials/wallet', need('materials'), wrap(async (req, res) => {
  res.json(await materialLedger.report(req.query.from, req.query.to));
}));
router.post('/materials/wallet', need('materials', true), express.json(), wrap(async (req, res) => {
  res.status(201).json(await materialLedger.post(req.body));
}));

router.get('/materials/stock', need('materials'), wrap(async (req, res) => {
  const rows = await db.q(`
    SELECT l.id loc_id, l.name location, l.kind, m.material, m.standard, m.unit, SUM(m.q) quantity
    FROM (SELECT to_loc_id loc, material, standard, unit, quantity q FROM material_moves WHERE kind IN ('buy','move') AND to_loc_id IS NOT NULL
          UNION ALL SELECT from_loc_id, material, standard, unit, -quantity FROM material_moves WHERE kind IN ('move','out','consume') AND from_loc_id IS NOT NULL) m
    JOIN locations l ON l.id = m.loc
    WHERE (? IS NULL OR l.id = ?)
    GROUP BY l.id, l.name, l.kind, m.material, m.standard, m.unit HAVING ABS(SUM(m.q)) > 0.0000001
    ORDER BY l.kind DESC, l.name, m.material`, [req.query.loc_id || null, req.query.loc_id || null]);
  if (req.query.fmt === 'xlsx') {
    return sendXlsx(res, { title: 'Material stock', columns: [{ key: 'location', h: 'Store / ship', w: 18 }, { key: 'material', h: 'Material', w: 22 },
      { key: 'standard', h: 'Standard', w: 14 }, { key: 'unit', h: 'Unit', w: 8 }, { key: 'quantity', h: 'Remaining quantity', t: 'num', fmt: '#,##0.000', w: 16 }], rows });
  }
  res.json(rows);
}));

// analysis by goods: previous remain, in, out, current remain (quantity and cash) between two dates,
// the 10 most consumed materials, and consumption cash per ship over time

module.exports = router;
