const express = require('express');
const db = require('../db');
const portdocs = require('../portdocs');
const { HttpError } = require('../http/error');
const { need } = require('../auth');
const { sendXlsx, fd } = require('../export');
const { wrap } = require('../http/shared');
const { r2 } = require('../services/amounts');

const router = express.Router();

const daysBetween = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1 : null);
const salary = (monthly, days, bonus, ded) => r2((Number(monthly) || 0) / 30 * (Number(days) || 0) + (Number(bonus) || 0) - (Number(ded) || 0));

async function getTx(id) {
  const t = await db.one(`SELECT t.*, s.name ship_name, s.imo, s.flag, s.call_sign, s.port_of_registry, s.map_color
                          FROM transactions t JOIN ships s ON s.id = t.ship_id WHERE t.id = ?`, [id]);
  if (!t) throw new HttpError(404, 'Transaction not found');
  return t;
}

// sailing
router.get('/sailing/years', need('sailing'), wrap(async (req, res) => {
  const rows = await db.q('SELECT DISTINCT year FROM transactions WHERE (? IS NULL OR ship_id = ?) ORDER BY year DESC', [req.query.ship_id || null, req.query.ship_id || null]);
  res.json(rows.map((r) => r.year));
}));

// profit of every sailing transaction of a year (optionally one ship), in time order
router.get('/sailing/profits', need('sailing'), wrap(async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const ship = Number(req.query.ship_id) || null;
  const rows = await db.q(`SELECT t.id, t.ship_id, s.name ship, t.sailing_no, t.status, t.begin_date, t.end_date, t.origin, t.destination,
      (SELECT COALESCE(SUM(cash),0) FROM transaction_items WHERE transaction_id = t.id AND direction = 'in') income,
      (SELECT COALESCE(SUM(cash),0) FROM transaction_items WHERE transaction_id = t.id AND direction = 'out') expense,
      (SELECT COALESCE(SUM(amount),0) FROM transaction_crew WHERE transaction_id = t.id) salary,
      (SELECT COALESCE(SUM(CASE WHEN direction='in' THEN cash END),0) FROM fees WHERE transaction_id = t.id) fee_in,
      (SELECT COALESCE(SUM(CASE WHEN direction='out' THEN cash END),0) FROM fees WHERE transaction_id = t.id) fee_out
    FROM transactions t JOIN ships s ON s.id = t.ship_id
    WHERE t.year = ? AND (? IS NULL OR t.ship_id = ?) ORDER BY COALESCE(t.begin_date, '9999-12-31'), t.sailing_no`, [year, ship, ship]);
  res.json(rows.map((r) => ({ ...r, profit: r2(r.income + r.fee_in - r.expense - r.salary - r.fee_out) })));
}));

router.get('/sailing/:id', need('sailing'), wrap(async (req, res) => res.json(await getTx(req.params.id))));

async function summary(id) {
  const t = await getTx(id);
  const [[items], [crew], [fees], budget, actualBySubject] = await Promise.all([
    db.q(`SELECT COALESCE(SUM(CASE WHEN direction='in' THEN cash END),0) income, COALESCE(SUM(CASE WHEN direction='out' THEN cash END),0) expense,
                 COALESCE(SUM(quantity),0) quantity FROM transaction_items WHERE transaction_id = ?`, [id]),
    db.q('SELECT COALESCE(SUM(amount),0) salary, COUNT(*) crew FROM transaction_crew WHERE transaction_id = ?', [id]),
    db.q(`SELECT COALESCE(SUM(CASE WHEN direction='in' THEN cash END),0) fee_in, COALESCE(SUM(CASE WHEN direction='out' THEN cash END),0) fee_out
          FROM fees WHERE transaction_id = ?`, [id]),
    db.q(`SELECT b.*, s.name subject FROM transaction_budget b LEFT JOIN subject_modes s ON s.id = b.subject_id WHERE b.transaction_id = ? ORDER BY b.sort_order, b.direction, b.id`, [id]),
    db.q(`SELECT subject_id, direction, SUM(cash) actual FROM transaction_items WHERE transaction_id = ? GROUP BY subject_id, direction`, [id]),
  ]);
  const actualOf = (sid, dir) => r2((actualBySubject.find((a) => a.subject_id === sid && a.direction === dir) || {}).actual);
  const budgetRows = budget.map((b) => {
    const actual = b.subject_id ? actualOf(b.subject_id, b.direction) : null;
    return { ...b, actual, variance: actual === null ? null : r2(b.direction === 'in' ? actual - b.planned_amount : b.planned_amount - actual) };
  });
  const income = r2(items.income), expense = r2(items.expense), sal = r2(crew.salary), feeIn = r2(fees.fee_in), feeOut = r2(fees.fee_out);
  const plannedIn = r2(budget.filter((b) => b.direction === 'in').reduce((s, b) => s + (Number(b.planned_amount) || 0), 0));
  const plannedOut = r2(budget.filter((b) => b.direction === 'out').reduce((s, b) => s + (Number(b.planned_amount) || 0), 0));
  return {
    transaction: t, income, expense, salary: sal, crew: crew.crew, fee_in: feeIn, fee_out: feeOut, quantity: Number(items.quantity),
    profit: r2(income + feeIn - expense - sal - feeOut),
    budget: { rows: budgetRows, planned_in: plannedIn, planned_out: plannedOut, planned_profit: r2(plannedIn - plannedOut) },
  };
}
router.get('/sailing/:id/summary', need('sailing'), wrap(async (req, res) => res.json(await summary(req.params.id))));

router.get('/sailing/:id/summary/export', need('sailing'), wrap(async (req, res) => {
  const s = await summary(req.params.id);
  const t = s.transaction;
  const rows = [
    { k: 'Income (goods in)', v: s.income }, { k: 'Other income (fees in)', v: s.fee_in }, { k: 'Expense (goods out)', v: -s.expense },
    { k: `Crew salary (${s.crew} marines)`, v: -s.salary }, { k: 'Fees paid', v: -s.fee_out }, { k: 'PROFIT', v: s.profit }, { k: '', v: null },
    { k: 'Budget income', v: s.budget.planned_in }, { k: 'Budget expense', v: -s.budget.planned_out }, { k: 'Budget profit', v: s.budget.planned_profit },
    ...s.budget.rows.map((b) => ({ k: `  ${b.direction === 'in' ? 'Income' : 'Expense'}: ${b.item || b.subject || ''}`, v: b.planned_amount, a: b.actual, d: b.variance })),
  ];
  await sendXlsx(res, {
    metadata: t,
    title: `Profit and budget – ${t.ship_name} ${t.sailing_no}`,
    info: [`Ship: ${t.ship_name}   Sailing no.: ${t.sailing_no}   ${fd(t.begin_date)} – ${fd(t.end_date)}`],
    columns: [{ key: 'k', h: 'Item', w: 40 }, { key: 'v', h: 'Amount / planned', t: 'num', w: 18 }, { key: 'a', h: 'Actual', t: 'num', w: 16 }, { key: 'd', h: 'Variance', t: 'num', w: 16 }],
    rows,
  });
}));

// add selected marines to the crew of a transaction
router.post('/sailing/:id/crew/add', need('sailing', true), express.json(), wrap(async (req, res) => {
  const t = await getTx(req.params.id);
  const ids = (req.body.employee_ids || []).map(Number).filter(Boolean);
  let added = 0;
  for (const eid of ids) {
    const e = await db.one('SELECT e.id, e.role_id, r.monthly_salary FROM employees e LEFT JOIN marine_roles r ON r.id = e.role_id WHERE e.id = ?', [eid]);
    if (!e) continue;
    const days = daysBetween(t.begin_date, t.end_date);
    const r = await db.q(`INSERT IGNORE INTO transaction_crew (transaction_id, employee_id, role_id, begin_date, end_date, monthly_salary, days, amount)
                          VALUES (?,?,?,?,?,?,?,?)`, [t.id, e.id, e.role_id, t.begin_date, t.end_date, e.monthly_salary, days, salary(e.monthly_salary, days)]);
    added += r.affectedRows;
  }
  res.json({ ok: true, added });
}));

// organise the crew from an older transaction
router.post('/sailing/:id/crew/copy', need('sailing', true), express.json(), wrap(async (req, res) => {
  const t = await getTx(req.params.id);
  const from = Number(req.body.from_id);
  if (!from || from === t.id) throw new HttpError(400, 'Select another transaction');
  const src = await db.q('SELECT employee_id, role_id, monthly_salary, sort_order FROM transaction_crew WHERE transaction_id = ?', [from]);
  const days = daysBetween(t.begin_date, t.end_date);
  let added = 0;
  for (const c of src) {
    const r = await db.q(`INSERT IGNORE INTO transaction_crew (transaction_id, employee_id, role_id, begin_date, end_date, monthly_salary, days, amount, sort_order)
                          VALUES (?,?,?,?,?,?,?,?,?)`, [t.id, c.employee_id, c.role_id, t.begin_date, t.end_date, c.monthly_salary, days, salary(c.monthly_salary, days), c.sort_order]);
    added += r.affectedRows;
  }
  res.json({ ok: true, added });
}));

// port-entry documents (China / Russia): defaults and missing data, then the docx / zip
router.get('/sailing/:id/port-docs/info', need('sailing'), wrap(async (req, res) => res.json(await portdocs.info(req.params.id))));
router.get('/sailing/:id/port-docs', need('sailing'), wrap(async (req, res) => {
  const f = await portdocs.build(req.params.id, req.query);
  const name = encodeURIComponent(f.filename);
  res.setHeader('Content-Type', f.type);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"; filename*=UTF-8''${name}`);
  res.end(f.buf);
}));

module.exports = router;
