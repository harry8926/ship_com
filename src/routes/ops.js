// Sailing (profit, budget, crew, port documents), certificate zips, material stock, ship positions, dashboard.
const fs = require('fs');
const path = require('path');
const express = require('express');
const docx = require('docx');
const archiver = require('archiver'); // archiver 7: CommonJS, runs on Node 18
const db = require('../db');
const { HttpError } = require('../crud');
const { need, can } = require('../auth');
const { sendXlsx, fd } = require('../export');
const { UPLOAD_DIR, wrap } = require('./api');

const router = express.Router();
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const daysBetween = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1 : null);
const salary = (monthly, days, bonus, ded) => r2((Number(monthly) || 0) / 30 * (Number(days) || 0) + (Number(bonus) || 0) - (Number(ded) || 0));

async function getTx(id) {
  const t = await db.one(`SELECT t.*, s.name ship_name, s.imo, s.flag, s.call_sign, s.port_of_registry, s.gross_tonnage, s.net_tonnage
                          FROM transactions t JOIN ships s ON s.id = t.ship_id WHERE t.id = ?`, [id]);
  if (!t) throw new HttpError(404, 'Transaction not found');
  return t;
}

// ---------------------------------------------------------------- sailing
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
    db.q(`SELECT b.*, s.name subject FROM transaction_budget b LEFT JOIN subject_modes s ON s.id = b.subject_id WHERE b.transaction_id = ? ORDER BY b.direction, b.id`, [id]),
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

// port entry document (crew list, IMO FAL form 5 layout) for Chinese or Russian ports
const PORT_DOC = {
  cn: {
    title: '船员名单 CREW LIST', sub: 'IMO FAL Form 5',
    head: [['船名 Name of ship', 'ship_name'], ['IMO编号 IMO number', 'imo'], ['呼号 Call sign', 'call_sign'], ['船旗国 Flag State', 'flag'],
      ['航次 Voyage No.', 'sailing_no'], ['抵达港 Port of arrival', 'port'], ['抵达日期 Date of arrival', 'arrival'], ['上一港 Last port of call', 'last_port']],
    cols: ['序号\nNo.', '姓名\nFamily name, given names', '职务\nRank', '国籍\nNationality', '出生日期\nDate of birth', '出生地\nPlace of birth', '护照号\nPassport No.', '海员证号\nSeaman\'s book No.'],
    sign: '船长签字 Signature of Master: ____________________        日期 Date: ____________',
  },
  ru: {
    title: 'СУДОВАЯ РОЛЬ / CREW LIST', sub: 'Форма ИМО ФАЛ 5 / IMO FAL Form 5',
    head: [['Название судна / Name of ship', 'ship_name'], ['Номер ИМО / IMO number', 'imo'], ['Позывной / Call sign', 'call_sign'], ['Флаг / Flag State', 'flag'],
      ['Номер рейса / Voyage No.', 'sailing_no'], ['Порт прибытия / Port of arrival', 'port'], ['Дата прибытия / Date of arrival', 'arrival'], ['Порт отхода / Last port of call', 'last_port']],
    cols: ['№\nNo.', 'Фамилия, имя\nFamily name, given names', 'Должность\nRank', 'Гражданство\nNationality', 'Дата рождения\nDate of birth', 'Место рождения\nPlace of birth', 'Паспорт №\nPassport No.', 'Паспорт моряка №\nSeaman\'s book No.'],
    sign: 'Подпись капитана / Signature of Master: ____________________        Дата / Date: ____________',
  },
};
router.get('/sailing/:id/port-doc', need('sailing'), wrap(async (req, res) => {
  const L = PORT_DOC[req.query.country];
  if (!L) throw new HttpError(400, 'country must be cn or ru');
  const t = await getTx(req.params.id);
  const crew = await db.q(`SELECT e.name, e.nationality, e.birthday, e.birthplace, e.passport_no, e.seaman_book_no, COALESCE(r.name, e.job_role) rank_name
                           FROM transaction_crew c JOIN employees e ON e.id = c.employee_id LEFT JOIN marine_roles r ON r.id = c.role_id
                           WHERE c.transaction_id = ? ORDER BY COALESCE(r.sort_order, 999), c.sort_order, e.name`, [t.id]);
  const vals = { ...t, port: req.query.port || t.destination || '', arrival: fd(req.query.arrival || t.end_date || ''), last_port: req.query.last_port || t.origin || '' };
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, PageOrientation, ShadingType } = docx;
  const widths = [700, 3300, 1900, 1500, 1500, 2100, 2000, 2138];
  const runs = (text, o = {}) => String(text ?? '').split('\n').map((s, i) => new TextRun({ text: s, break: i ? 1 : 0, size: o.size || 18, bold: o.bold }));
  const cell = (text, w, o = {}) => new TableCell({ width: { size: w, type: WidthType.DXA }, margins: { top: 50, bottom: 50, left: 70, right: 70 },
    shading: o.head ? { type: ShadingType.CLEAR, fill: 'E8EDF3', color: 'auto' } : undefined,
    children: [new Paragraph({ alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT, children: runs(text, o) })] });
  const headRows = [];
  for (let i = 0; i < L.head.length; i += 2) {
    const a = L.head[i], b = L.head[i + 1];
    headRows.push(new TableRow({ children: [cell(a[0], 3000, { head: true, bold: true }), cell(vals[a[1]], 4569), cell(b[0], 3000, { head: true, bold: true }), cell(vals[b[1]], 4569)] }));
  }
  const crewRows = [new TableRow({ tableHeader: true, children: L.cols.map((c, i) => cell(c, widths[i], { head: true, bold: true, center: true, size: 16 })) })];
  crew.forEach((c, i) => crewRows.push(new TableRow({ children: [i + 1, c.name, c.rank_name, c.nationality, fd(c.birthday), c.birthplace, c.passport_no, c.seaman_book_no]
    .map((v, j) => cell(v ?? '', widths[j], { center: j === 0 })) })));
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Arial', size: 18 } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }, margin: { top: 850, bottom: 850, left: 850, right: 850 } } },
      children: [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: L.title, bold: true, size: 32 })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: L.sub, size: 18, color: '555555' })] }),
        new Table({ width: { size: 15138, type: WidthType.DXA }, columnWidths: [3000, 4569, 3000, 4569], rows: headRows }),
        new Paragraph({ children: [] }),
        new Table({ width: { size: 15138, type: WidthType.DXA }, columnWidths: widths, rows: crewRows }),
        new Paragraph({ spacing: { before: 400 }, children: [new TextRun({ text: L.sign, size: 20 })] }),
      ],
    }],
  });
  const name = `crew_list_${req.query.country}_${t.ship_name}_${t.sailing_no}`.replace(/[^\w.-]+/g, '_');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.docx"`);
  res.end(await Packer.toBuffer(doc));
}));

// ---------------------------------------------------------------- certificate photos as zip, grouped by certificate type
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

// ---------------------------------------------------------------- materials stock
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
router.get('/materials/analysis', need('materials'), wrap(async (req, res) => {
  const okDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
  const from = okDate(req.query.from), to = okDate(req.query.to) || new Date().toISOString().slice(0, 10);
  if (from && from > to) throw new HttpError(400, 'Start date is after end date');
  const loc = Number(req.query.loc_id) || null;
  const moves = await db.q(`SELECT m.kind, COALESCE(m.move_date, '1900-01-01') d, m.material, m.standard, m.unit, m.quantity, m.price, m.cash, m.from_loc_id, m.to_loc_id,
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
    return sendXlsx(res, { title: 'Material analysis', info: [`Period: ${from || 'beginning'} – ${to}   Location: ${locName}`, 'Movements without a cash amount are valued at the average purchase price.'],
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

// ---------------------------------------------------------------- ship positions and dashboard
async function latestStates() {
  return db.q(`SELECT s.id ship_id, s.name ship, st.state, st.state_time, st.lat, st.lon, st.speed_kn, st.course, st.port, st.note
               FROM ships s LEFT JOIN ship_states st ON st.id = (SELECT id FROM ship_states x WHERE x.ship_id = s.id ORDER BY state_time DESC, id DESC LIMIT 1)
               ORDER BY s.sort_order, s.id`);
}
const shipsOrSailing = (req, res, next) => (can(req.user, 'ships') || can(req.user, 'sailing') ? next() : res.status(403).json({ error: 'No view privilege for ships' }));
router.get('/ships/latest', shipsOrSailing, wrap(async (req, res) => res.json(await latestStates())));

// track of each ship during its current transaction (or of one given transaction): reported positions in time order
async function tracks(txId) {
  let txs;
  if (txId) txs = await db.q('SELECT t.*, s.name ship FROM transactions t JOIN ships s ON s.id = t.ship_id WHERE t.id = ?', [txId]);
  else {
    txs = [];
    for (const s of await db.q('SELECT id, name FROM ships ORDER BY sort_order, id')) {
      const t = await db.one(`SELECT t.*, ? ship FROM transactions t WHERE t.ship_id = ? AND t.status <> 'finished' AND t.begin_date IS NOT NULL AND t.begin_date <= CURDATE()
                              ORDER BY (t.status = 'sailing') DESC, t.begin_date DESC, t.id DESC LIMIT 1`, [s.name, s.id]);
      if (t) txs.push(t);
    }
  }
  const out = [];
  for (const t of txs) {
    const points = t.begin_date ? await db.q(`SELECT state_time, state, lat, lon, speed_kn, course, port FROM ship_states
        WHERE ship_id = ? AND lat IS NOT NULL AND lon IS NOT NULL AND state_time >= ?
          AND (? IS NULL OR ? <> 'finished' OR state_time < DATE_ADD(?, INTERVAL 1 DAY))
        ORDER BY state_time, id`, [t.ship_id, t.begin_date, t.end_date, t.status, t.end_date]) : [];
    out.push({ ship_id: t.ship_id, ship: t.ship, tx: { id: t.id, sailing_no: t.sailing_no, status: t.status, origin: t.origin, destination: t.destination,
      begin_date: t.begin_date, end_date: t.end_date }, points });
  }
  return out;
}
router.get('/ships/tracks', shipsOrSailing,
  wrap(async (req, res) => res.json(await tracks(Number(req.query.transaction_id) || null))));

// certificates that are expired or expire within `days` days
function expiring(days) {
  return db.q(`SELECT 'ship' kind, c.id, s.name owner, s.id ship_id, COALESCE(c.name, ct.name) cert, ct.name type_name, c.expire_date, DATEDIFF(c.expire_date, CURDATE()) days_left
        FROM ship_certs c JOIN ships s ON s.id = c.ship_id LEFT JOIN cert_types ct ON ct.id = c.type_id
        WHERE c.expire_date IS NOT NULL AND c.expire_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
      UNION ALL
      SELECT 'marine', c.id, e.name, e.ship_id, COALESCE(c.name, ct.name), ct.name, c.expire_date, DATEDIFF(c.expire_date, CURDATE())
        FROM marine_certs c JOIN employees e ON e.id = c.employee_id LEFT JOIN cert_types ct ON ct.id = c.type_id
        WHERE c.expire_date IS NOT NULL AND c.expire_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
      ORDER BY expire_date`, [days, days]);
}

// light status for the desktop client's tray: unread mail and certificate alarms of the logged-in user
router.get('/notify', wrap(async (req, res) => {
  const u = req.user;
  const mail = await db.q(`SELECT m.id, m.subject, m.created_at, COALESCE(su.full_name, su.username, '') sender
      FROM mail_recipients r JOIN mail_messages m ON m.id = r.message_id LEFT JOIN users su ON su.id = m.sender_id
      WHERE r.user_id = ? AND r.state = 0 AND r.read_at IS NULL ORDER BY m.created_at DESC, m.id DESC LIMIT 20`, [u.id]);
  const { unread } = await db.one('SELECT COUNT(*) unread FROM mail_recipients WHERE user_id = ? AND state = 0 AND read_at IS NULL', [u.id]);
  let certs = null;
  if (can(u, 'certificates')) {
    const rows = await expiring(30);
    certs = { expired: rows.filter((x) => x.days_left < 0).length, soon: rows.filter((x) => x.days_left >= 0).length,
      items: rows.slice(0, 10).map((x) => ({ kind: x.kind, owner: x.owner, cert: x.cert, expire_date: x.expire_date, days_left: x.days_left })) };
  }
  res.json({ user: u.full_name || u.username, mail: { unread, latest: mail }, certs });
}));

router.get('/dashboard', wrap(async (req, res) => {
  const u = req.user, out = {};
  const year = Number(req.query.year) || new Date().getFullYear();
  out.year = year;
  if (can(u, 'sailing')) {
    out.current = await db.q(`SELECT t.id, t.sailing_no, t.status, t.begin_date, t.end_date, t.origin, t.destination, s.name ship,
        (SELECT COALESCE(SUM(CASE WHEN direction='in' THEN cash ELSE -cash END),0) FROM transaction_items i WHERE i.transaction_id = t.id)
        - (SELECT COALESCE(SUM(amount),0) FROM transaction_crew c WHERE c.transaction_id = t.id)
        + (SELECT COALESCE(SUM(CASE WHEN direction='in' THEN cash ELSE -cash END),0) FROM fees f WHERE f.transaction_id = t.id) profit
      FROM transactions t JOIN ships s ON s.id = t.ship_id
      WHERE t.status <> 'finished' OR t.end_date >= CURDATE() ORDER BY t.begin_date DESC LIMIT 20`);
    out.profits = await db.q(`SELECT s.id, s.name ship, COUNT(DISTINCT t.id) sailings,
        COALESCE(SUM(x.income),0) income, COALESCE(SUM(x.expense),0) expense, COALESCE(SUM(x.salary),0) salary, COALESCE(SUM(x.fees),0) fees,
        COALESCE(SUM(x.income - x.expense - x.salary - x.fees),0) profit
      FROM ships s LEFT JOIN transactions t ON t.ship_id = s.id AND t.year = ?
      LEFT JOIN (SELECT t2.id,
          (SELECT COALESCE(SUM(cash),0) FROM transaction_items WHERE transaction_id = t2.id AND direction = 'in') income,
          (SELECT COALESCE(SUM(cash),0) FROM transaction_items WHERE transaction_id = t2.id AND direction = 'out') expense,
          (SELECT COALESCE(SUM(amount),0) FROM transaction_crew WHERE transaction_id = t2.id) salary,
          (SELECT COALESCE(SUM(CASE WHEN direction='out' THEN cash ELSE -cash END),0) FROM fees WHERE transaction_id = t2.id) fees
        FROM transactions t2 WHERE t2.year = ?) x ON x.id = t.id
      GROUP BY s.id, s.name ORDER BY s.sort_order, s.id`, [year, year]);
  }
  if (can(u, 'fees')) {
    out.balances = await db.q(`SELECT ft.id, ft.name, ft.opening_balance,
        COALESCE(SUM(CASE WHEN f.direction='in' THEN f.cash END),0) cash_in, COALESCE(SUM(CASE WHEN f.direction='out' THEN f.cash END),0) cash_out,
        ft.opening_balance + COALESCE(SUM(CASE WHEN f.direction='in' THEN f.cash ELSE -f.cash END),0) balance
      FROM fee_types ft LEFT JOIN fees f ON f.fee_type_id = ft.id AND (ft.balance_date IS NULL OR f.fee_date >= ft.balance_date)
      GROUP BY ft.id ORDER BY ft.sort_order, ft.id`);
  }
  if (can(u, 'ships')) { out.states = await latestStates(); out.tracks = await tracks(null); }
  if (can(u, 'certificates')) out.expiring = await expiring(Number(req.query.days) || 30);
  if (can(u, 'tax')) {
    out.tax = await db.one(`SELECT (SELECT COALESCE(SUM(planned_cash),0) FROM tax_plans WHERE plan_year = ?) planned,
                                   (SELECT COALESCE(SUM(cash),0) FROM tax_payments WHERE YEAR(pay_date) = ?) paid`, [year, year]);
  }
  res.json(out);
}));

module.exports = router;
