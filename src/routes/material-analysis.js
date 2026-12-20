const express = require('express');
const db = require('../db');
const { HttpError } = require('../http/error');
const { need } = require('../auth');
const { sendXlsx } = require('../export');
const { wrap } = require('../http/shared');
const { r2 } = require('../services/amounts');

const router = express.Router();

router.get('/materials/analysis', need('materials'), wrap(async (req, res) => {
  const okDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
  const from = okDate(req.query.from), to = okDate(req.query.to) || new Date().toISOString().slice(0, 10);
  if (from && from > to) throw new HttpError(400, 'Start date is after end date');
  const loc = Number(req.query.loc_id) || null;
  const moves = await db.q(`SELECT m.kind, COALESCE(m.move_date, '1900-01-01') d, m.material, m.standard, m.unit, m.quantity,
                              m.price * m.exchange_rate price, m.cash * m.exchange_rate cash, m.from_loc_id, m.to_loc_id,
                              tl.kind to_kind, tl.name to_name, tl.ship_id to_ship
                            FROM material_moves m LEFT JOIN locations tl ON tl.id = m.to_loc_id
                            WHERE m.move_date IS NULL OR m.move_date <= ? ORDER BY d, m.id`, [to]);
  const keyOf = (m) => [m.material || '', m.standard || '', m.unit || ''].join('\u0001').toLowerCase();
  // average purchase cost per unit, to value movements without a cash amount (moves, out, consume)
  const cost = new Map();
  for (const m of moves) {
    if (m.kind !== 'buy') continue;
    const q = Number(m.quantity) || 0, c = Number(m.cash) || q * (Number(m.price) || 0);
    const x = cost.get(keyOf(m)) || { q: 0, c: 0 }; x.q += q; x.c += c; cost.set(keyOf(m), x);
  }
  const value = (m) => {
    const q = Number(m.quantity) || 0;
    if (Number(m.cash)) return Number(m.cash);
    if (Number(m.price)) return q * Number(m.price);
    const x = cost.get(keyOf(m));
    return x && x.q ? q * (x.c / x.q) : 0;
  };
  const groups = new Map();
  const g = (m) => {
    const k = keyOf(m);
    if (!groups.has(k)) groups.set(k, { material: m.material, standard: m.standard, unit: m.unit, prev_qty: 0, prev_cash: 0, in_qty: 0, in_cash: 0, out_qty: 0, out_cash: 0, cons_qty: 0, cons_cash: 0 });
    return groups.get(k);
  };
  const inPeriod = (m) => !from || m.d >= from;
  const unit = from && (Date.parse(to) - Date.parse(from)) / 86400000 <= 62 ? 'day' : 'month';
  const bucket = (d) => (unit === 'day' ? d.slice(0, 10) : d.slice(0, 7));
  const byShip = new Map();
  let firstConsume = null;
  for (const m of moves) {
    const q = Number(m.quantity) || 0, c = value(m);
    // whole company: buying brings material in, out/consume takes it out, moves stay inside
    // one store or ship: everything that arrives there is in, everything that leaves is out
    const isIn = loc ? ['buy', 'move'].includes(m.kind) && m.to_loc_id === loc : m.kind === 'buy';
    const isOut = loc ? ['move', 'out', 'consume'].includes(m.kind) && m.from_loc_id === loc : ['out', 'consume'].includes(m.kind);
    const isCons = m.kind === 'consume' && (!loc || m.from_loc_id === loc || m.to_loc_id === loc);
    if (!isIn && !isOut && !isCons) continue;
    const r = g(m);
    if (!inPeriod(m)) {
      if (isIn) { r.prev_qty += q; r.prev_cash += c; }
      if (isOut) { r.prev_qty -= q; r.prev_cash -= c; }
      continue;
    }
    if (isIn) { r.in_qty += q; r.in_cash += c; }
    if (isOut) { r.out_qty += q; r.out_cash += c; }
    if (isCons) {
      r.cons_qty += q; r.cons_cash += c;
      if (m.to_kind === 'ship' && m.d > '1900-01-01') {
        const b = byShip.get(m.to_ship) || new Map();
        b.set(bucket(m.d), (b.get(bucket(m.d)) || 0) + c);
        byShip.set(m.to_ship, b);
        if (!firstConsume || m.d < firstConsume) firstConsume = m.d;
      }
    }
  }
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const all = [...groups.values()].map((r) => ({
    material: r.material, standard: r.standard, unit: r.unit,
    prev_qty: r3(r.prev_qty), prev_cash: r2(r.prev_cash), in_qty: r3(r.in_qty), in_cash: r2(r.in_cash), out_qty: r3(r.out_qty), out_cash: r2(r.out_cash),
    remain_qty: r3(r.prev_qty + r.in_qty - r.out_qty), remain_cash: r2(r.prev_cash + r.in_cash - r.out_cash), cons_qty: r3(r.cons_qty), cons_cash: r2(r.cons_cash),
  }));
  const rows = all.filter((r) => r.prev_qty || r.in_qty || r.out_qty || r.remain_qty || r.prev_cash || r.in_cash || r.out_cash)
    .sort((a, b) => String(a.material || '').localeCompare(String(b.material || '')) || String(a.standard || '').localeCompare(String(b.standard || '')));
  if (req.query.fmt === 'xlsx') {
    const locName = loc ? (await db.one('SELECT name FROM locations WHERE id = ?', [loc]))?.name : 'all stores and ships';
    const Q = (key, h) => ({ key, h, t: 'num', fmt: '#,##0.000', w: 13 }), C = (key, h) => ({ key, h, t: 'num', fmt: '#,##0.00', w: 14, sum: true });
    return sendXlsx(res, { title: 'Material analysis (USD)', info: [`Period: ${from || 'beginning'} – ${to}   Location: ${locName}`, 'Movements without a cash amount are valued at the average purchase price in USD.'],
      columns: [{ key: 'material', h: 'Material', w: 22 }, { key: 'standard', h: 'Standard', w: 14 }, { key: 'unit', h: 'Unit', w: 8 },
        Q('prev_qty', 'Previous qty'), C('prev_cash', 'Previous cash'), Q('in_qty', 'In qty'), C('in_cash', 'In cash'),
        Q('out_qty', 'Out qty'), C('out_cash', 'Out cash'), Q('remain_qty', 'Current qty'), C('remain_cash', 'Current cash')], rows });
  }
  // top 10 consumed materials: by cash, or by quantity when no cash is known
  const consumed = all.filter((r) => r.cons_qty || r.cons_cash);
  const byCash = consumed.some((r) => r.cons_cash);
  const top = consumed.sort((a, b) => (byCash ? b.cons_cash - a.cons_cash : b.cons_qty - a.cons_qty)).slice(0, 10)
    .map((r) => ({ material: r.material, standard: r.standard, unit: r.unit, qty: r.cons_qty, cash: r.cons_cash }));
  // consumption cash per ship per day or month; every ship keeps its place (and colour) from the ship order
  const ships = await db.q('SELECT id, name FROM ships ORDER BY sort_order, id');
  const buckets = [];
  const startB = from || firstConsume;
  if (startB) {
    const d = new Date(startB.slice(0, 10) + 'T00:00:00Z'), end = new Date(to + 'T00:00:00Z');
    if (unit === 'month') d.setUTCDate(1);
    while (d <= end && buckets.length < 400) {
      buckets.push(d.toISOString().slice(0, unit === 'day' ? 10 : 7));
      if (unit === 'day') d.setUTCDate(d.getUTCDate() + 1); else d.setUTCMonth(d.getUTCMonth() + 1);
    }
  }
  const series = ships.map((s, i) => ({ ship_id: s.id, ship: s.name, slot: i, values: buckets.map((b) => r2((byShip.get(s.id) || new Map()).get(b) || 0)) }))
    .filter((x) => x.values.some(Boolean));
  res.json({ rows, top, topBy: byCash ? 'cash' : 'qty', byShip: { unit, buckets, series }, from, to });
}));

module.exports = router;
