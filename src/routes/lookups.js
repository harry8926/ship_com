const express = require('express');
const db = require('../db');
const { HttpError } = require('../http/error');
const { ASSIGNABLE_MODULES, need } = require('../auth');
const { wrap } = require('../http/shared');

const router = express.Router();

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
  if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) throw new HttpError(400, 'Choose a valid ship color.');
  const result = await db.q('UPDATE ships SET map_color = ? WHERE id = ?', [color.toLowerCase(), req.params.id]);
  if (!result.affectedRows) throw new HttpError(404, 'Ship not found.');
  res.json({ ok: true });
}));

module.exports = router;
