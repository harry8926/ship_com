'use strict';
const db = require('../db');
const { HttpError } = require('../http/error');

const CURRENCIES = ['USD', 'CNY', 'EUR', 'GBP', 'JPY', 'KRW', 'RUB', 'HKD', 'SGD', 'AED', 'VND'];
const billedUSD = 'ROUND(COALESCE(m.cash, m.quantity * m.price, 0) * m.exchange_rate, 2)';
const walletFrom = 'FROM material_wallet w JOIN material_moves m ON m.id = w.move_id JOIN material_clients c ON c.id = w.client_id';
const direction = "CASE WHEN m.kind = 'out' THEN 'in' ELSE 'out' END";

function validDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const time = new Date(value + 'T00:00:00Z');
  return Number.isFinite(time.getTime()) && time.toISOString().slice(0, 10) === value;
}

function validateRates(_conn, { rows }) {
  for (const row of rows) {
    const rate = Number(row.usd_rate);
    if (!validDate(row.rate_date) || !CURRENCIES.slice(1).includes(row.currency) ||
        !(rate > 0 && rate < 1e10 && rate === Number(rate.toFixed(8)))) {
      throw new HttpError(400, 'Enter a date, a non-USD currency, and a positive USD rate with at most eight decimal places.');
    }
  }
}

async function prepareMovements(conn, { rows, deleted, parent }) {
  const ids = [...new Set([...deleted, ...rows.map((row) => row.id)].filter(Boolean).map(Number))].sort((a, b) => a - b);
  const existing = new Map();
  if (ids.length) {
    const [current] = await conn.query(
      'SELECT id, move_date, currency, exchange_rate FROM material_moves WHERE id IN (?) AND kind = ? ORDER BY id FOR UPDATE', [ids, parent]);
    current.forEach((row) => existing.set(row.id, row));
    if (current.length) {
      const [posted] = await conn.query('SELECT move_id FROM material_wallet WHERE move_id IN (?) LIMIT 1', [current.map((row) => row.id)]);
      if (posted.length) throw new HttpError(409, 'A movement posted to the wallet cannot be edited or deleted.');
    }
  }
  for (const row of rows) {
    const old = existing.get(Number(row.id));
    const currency = row.currency === undefined ? old?.currency || 'USD' : row.currency || 'USD';
    if (!CURRENCIES.includes(currency)) throw new HttpError(400, 'Choose a supported currency.');
    const date = row.move_date === undefined ? old?.move_date : row.move_date;
    row.currency = currency;
    if (currency === 'USD') row.exchange_rate = 1;
    else if (old?.currency === currency && old.move_date === date) row.exchange_rate = old.exchange_rate;
    else {
      if (!validDate(date)) throw new HttpError(400, 'Enter a movement date before selecting a foreign currency.');
      const [rates] = await conn.query('SELECT usd_rate FROM material_exchange_rates WHERE rate_date = ? AND currency = ?', [date, currency]);
      if (!rates.length) throw new HttpError(400, 'Set the daily ' + currency + ' exchange rate for ' + date + ' before saving.');
      row.exchange_rate = rates[0].usd_rate;
    }
  }
}

function candidates(kind) {
  return db.q(`SELECT m.id, m.move_date, m.material, m.standard, m.unit, m.seller, m.cash, m.currency, ${billedUSD} billed
    FROM material_moves m LEFT JOIN material_wallet w ON w.move_id = m.id
    WHERE m.kind = ? AND w.move_id IS NULL
    ORDER BY m.move_date DESC, m.id DESC`, [kind]);
}

async function post({ move_id, client, paid_on, paid_usd, note } = {}) {
  const id = Number(move_id);
  const amount = String(paid_usd ?? '').trim();
  const name = typeof client === 'string' ? client.trim() : '';
  if (!Number.isSafeInteger(id) || id <= 0 || !name || name.length > 150 || !validDate(paid_on) ||
      !/^\d{1,16}(\.\d{1,2})?$/.test(amount)) {
    throw new HttpError(400, 'Select a saved movement and enter a client, payment date, and USD amount with up to two decimals.');
  }
  return db.tx(async (conn) => {
    const [[move]] = await conn.query("SELECT id FROM material_moves WHERE id = ? AND kind IN ('buy','out') FOR UPDATE", [id]);
    if (!move) throw new HttpError(404, 'Saved Buy or Out movement not found.');
    const [[existing]] = await conn.query('SELECT id FROM material_wallet WHERE move_id = ?', [id]);
    if (existing) throw new HttpError(409, 'A payment has already been posted for this movement.');
    const [record] = await conn.query('INSERT INTO material_clients (name) VALUES (?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)', [name]);
    const [entry] = await conn.query('INSERT INTO material_wallet (move_id, client_id, paid_on, paid_usd, note) VALUES (?,?,?,?,?)',
      [id, record.insertId, paid_on, amount, typeof note === 'string' ? note.trim().slice(0, 255) || null : null]);
    return { id: entry.insertId };
  });
}

function report(from, to) {
  if (!validDate(from) || !validDate(to) || from > to) throw new HttpError(400, 'Choose a valid date interval.');
  const movementBalance = `CASE WHEN m.kind = 'out' THEN ${billedUSD} - w.paid_usd ELSE w.paid_usd - ${billedUSD} END`;
  return db.tx(async (conn) => {
    const [rows] = await conn.query(`SELECT w.*, c.name client, m.material, m.move_date, m.currency, ${direction} direction,
        ${billedUSD} billed, ${billedUSD} - w.paid_usd difference
      ${walletFrom} WHERE w.paid_on BETWEEN ? AND ? ORDER BY w.paid_on, w.id`, [from, to]);
    const [clients] = await conn.query(`SELECT c.id, c.name,
        SUM(CASE WHEN m.kind = 'out' AND w.paid_on >= ? THEN w.paid_usd ELSE 0 END) cash_in,
        SUM(CASE WHEN m.kind = 'buy' AND w.paid_on >= ? THEN w.paid_usd ELSE 0 END) cash_out,
        SUM(CASE WHEN m.kind = 'out' THEN w.paid_usd ELSE 0 END) total_in,
        SUM(CASE WHEN m.kind = 'buy' THEN w.paid_usd ELSE 0 END) total_out,
        SUM(GREATEST(0, ${movementBalance})) credit,
        SUM(GREATEST(0, -(${movementBalance}))) debt
      ${walletFrom} WHERE w.paid_on <= ? GROUP BY c.id, c.name ORDER BY c.name`, [from, from, to]);
    const [knownClients] = await conn.query('SELECT id, name FROM material_clients ORDER BY name');
    return { rows, clients, knownClients };
  });
}

module.exports = { CURRENCIES, validateRates, prepareMovements, candidates, post, report };
