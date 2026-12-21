const express = require('express');
const db = require('../db');
const { need } = require('../auth');
const { wrap } = require('../http/shared');
const { HttpError } = require('../http/error');
const { sendXlsx, columnsOf } = require('../export');
const { material_moves } = require('../resources/materials');
const { clean } = require('../resources/crud');

const router = express.Router();
const view = need('materials');
const edit = need('materials', true);
const json = express.json({ limit: '5mb' });
const columns = columnsOf(material_moves, ['material', 'standard', 'unit', 'quantity', 'price', 'cash', 'note']);
columns.find((c) => c.key === 'cash').sum = true;

function fields(body) {
  const date = String(body.ticket_date || '');
  if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) throw new HttpError(400, 'Enter a valid ticket date');
  const number = Number(body.ticket_no);
  if (!Number.isInteger(number) || number < 1 || number > 2147483647)
    throw new HttpError(400, 'Enter a positive ticket number up to 2147483647');
  return { ticket_month: date.slice(0, 7), ticket_no: number, ticket_date: date };
}

function documentData(body) {
  const ticket = fields(body);
  for (const key of ['inner_unit', 'outer_unit', 'business_type', 'note']) {
    ticket[key] = String(body[key] ?? '').trim();
    if (ticket[key].length > (key === 'note' ? 500 : 200)) throw new HttpError(400, 'Ticket field too long');
  }
  if (!Array.isArray(body.items)) throw new HttpError(400, 'Ticket items are required');
  ticket.items = body.items.map((row, i) => {
    const item = {};
    for (const c of columns) item[c.key] = clean(c, row?.[c.key], c.key) ?? null;
    if (!item.material) throw new HttpError(400, `Enter a goods name on row ${i + 1}`);
    return item;
  });
  return ticket;
}

async function write(sql, params) {
  try {
    return await db.q(sql, params);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'That ticket number already exists in this month');
    throw error;
  }
}

router.get('/', view, wrap(async (req, res) => {
  const month = String(req.query.month || '');
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400, 'Choose a month');
  res.json(await db.q('SELECT id, ticket_no, ticket_date FROM material_tickets WHERE ticket_month = ? ORDER BY ticket_no DESC', [month]));
}));

router.get('/:id', view, wrap(async (req, res) => {
  const ticket = await db.one('SELECT * FROM material_tickets WHERE id = ?', [Number(req.params.id)]);
  if (!ticket) throw new HttpError(404, 'Ticket not found');
  res.json({ ...ticket, items: JSON.parse(ticket.items) });
}));

router.post('/', edit, json, wrap(async (req, res) => {
  const result = await write('INSERT INTO material_tickets SET ?', [{ ...fields(req.body), items: '[]' }]);
  res.status(201).json({ id: result.insertId });
}));

router.put('/:id', edit, json, wrap(async (req, res) => {
  const ticket = documentData(req.body);
  ticket.items = JSON.stringify(ticket.items);
  const result = await write('UPDATE material_tickets SET ? WHERE id = ?', [ticket, Number(req.params.id)]);
  if (!result.affectedRows) throw new HttpError(404, 'Ticket not found');
  res.json({ ok: true });
}));

router.delete('/:id', edit, wrap(async (req, res) => {
  const result = await db.q('DELETE FROM material_tickets WHERE id = ?', [Number(req.params.id)]);
  if (!result.affectedRows) throw new HttpError(404, 'Ticket not found');
  res.json({ ok: true });
}));

// Export the same values the user sees, including pending edits.
router.post('/xlsx', view, json, wrap(async (req, res) => {
  const t = documentData(req.body);
  await sendXlsx(res, {
    title: `Material ticket #${t.ticket_no}`,
    filename: `ticket-${t.ticket_month}-${t.ticket_no}`,
    info: [`Date: ${t.ticket_date}`, `Inner unit: ${t.inner_unit}`, `Outer unit: ${t.outer_unit}`,
      `Business type: ${t.business_type}`, `Note: ${t.note}`],
    columns, rows: t.items,
  });
}));

module.exports = router;
