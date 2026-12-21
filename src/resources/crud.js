// Generic list / bulk-save engine for the resources in this directory
const db = require('../db');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DT_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/;
const { HttpError } = require('../http/error');

function clean(col, v, key) {
  if (v === undefined) return undefined;
  if (v === '' || v === null) return col.t === 'bool' ? 0 : null;
  switch (col.t) {
    case 'str': return String(v).trim().slice(0, col.max || 500) || null;
    case 'text': return String(v).slice(0, col.max || 65535) || null;
    case 'int': { const n = parseInt(v, 10); if (Number.isNaN(n)) throw new HttpError(400, `${col.h || key}: "${v}" is not a whole number`); return n; }
    case 'num': { const n = Number(String(v).replace(/,/g, '')); if (!Number.isFinite(n)) throw new HttpError(400, `${col.h || key}: "${v}" is not a number`); return n; }
    case 'date': { const s = String(v).slice(0, 10); if (!DATE_RE.test(s)) throw new HttpError(400, `${col.h || key}: "${v}" is not a date (YYYY-MM-DD)`); return s; }
    case 'datetime': { const s = String(v).replace('T', ' ').slice(0, 19); if (!DT_RE.test(s)) throw new HttpError(400, `${col.h || key}: "${v}" is not a date-time`); return s.length === 16 ? s + ':00' : s; }
    case 'bool': return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0;
    case 'enum': if (!col.values.includes(v)) throw new HttpError(400, `${col.h || key}: "${v}" must be one of ${col.values.join(', ')}`); return v;
    default: return v;
  }
}

function where(res, query) {
  const w = [], p = [];
  if (res.where) { w.push(res.where); p.push(...(res.whereParams || [])); }
  if (res.parent) {
    const pv = query[res.parent];
    if (pv === undefined || pv === '') throw new HttpError(400, `${res.parent} is required`);
    w.push(`t.${res.parent} = ?`); p.push(pv);
  }
  for (const [param, f] of Object.entries(res.filters || {})) {
    const v = query[param];
    if (v === undefined || v === '' || v === null) continue;
    switch (f.op) {
      case 'like': w.push('(' + f.cols.map((c) => `${c} LIKE ?`).join(' OR ') + ')'); f.cols.forEach(() => p.push(`%${v}%`)); break;
      case 'eq': w.push(`${f.cols[0]} = ?`); p.push(v); break;
      case 'gte': w.push(`${f.cols[0]} >= ?`); p.push(v); break;
      case 'lte': w.push(`${f.cols[0]} <= ?`); p.push(v); break;
      case 'year': w.push(`YEAR(${f.cols[0]}) = ?`); p.push(v); break;
      case 'expiring': w.push(`${f.cols[0]} IS NOT NULL AND ${f.cols[0]} <= DATE_ADD(CURDATE(), INTERVAL ? DAY)`); p.push(Number(v) || 30); break;
      case 'sql': w.push(f.sql); for (let i = 0; i < (f.n || 1); i++) p.push(v); break;
    }
  }
  return { sql: w.length ? 'WHERE ' + w.join(' AND ') : '', params: p };
}

async function list(res, query = {}, paginate = false) {
  const joins = [], sel = ['t.*'];
  Object.entries(res.cols).forEach(([k, c], i) => {
    if (!c.ref) return;
    joins.push(`LEFT JOIN ${c.ref.table} j${i} ON j${i}.id = t.${k}`);
    sel.push(`j${i}.${c.ref.label} AS ${k}__label`);
  });
  if (res.extraSelect) sel.push(...res.extraSelect);
  const w = where(res, query);
  const sql = `SELECT ${sel.join(', ')} FROM ${res.table} t ${joins.join(' ')} ${res.joinOrder || ''} ${w.sql} ORDER BY ${res.order || 't.id'}`;
  if (!paginate) return db.q(sql, w.params);

  const pageSize = Number(query.page_size ?? 25);
  const requested = Number(query.page ?? 1);
  if (!Number.isSafeInteger(requested) || requested < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1)
    throw new HttpError(400, 'Invalid page or page size');
  const { total } = await db.one(`SELECT COUNT(*) total FROM ${res.table} t ${w.sql}`, w.params);
  const page = Math.min(requested, Math.max(1, Math.ceil(total / pageSize)));
  const rows = await db.q(sql + ' LIMIT ? OFFSET ?', [...w.params, pageSize, (page - 1) * pageSize]);
  return { rows, total, page, pageSize };
}

// body: { rows: [{id?, ...}], deleted: [id], parent: value }
async function save(res, body = {}) {
  const rows = Array.isArray(body.rows) ? body.rows : [];
  const deleted = (Array.isArray(body.deleted) ? body.deleted : []).map(Number).filter(Boolean);
  const cols = Object.entries(res.cols).filter(([, c]) => !c.readonly);
  let parentVal;
  if (res.parent) {
    parentVal = body.parent;
    if (parentVal === undefined || parentVal === null || parentVal === '') throw new HttpError(400, `${res.parent} is required`);
  }
  const ids = [];
  await db.tx(async (conn) => {
    // a resource can check or change the rows first, inside the same transaction
    if (typeof res.beforeSave === 'function') await res.beforeSave(conn, { rows, deleted, parent: parentVal, metadata: body.metadata });
    for (const id of deleted) {
      const [r] = await conn.query(`DELETE FROM ${res.table} WHERE id = ?${res.parent ? ` AND ${res.parent} = ?` : ''}`, res.parent ? [id, parentVal] : [id]);
      if (!r.affectedRows) throw new HttpError(404, `row ${id} not found`);
    }
    for (const [i, row] of rows.entries()) {
      const data = {};
      for (const [k, c] of cols) {
        const v = clean(c, row[k], k);
        if (v !== undefined) data[k] = v;
      }
      Object.assign(data, res.fixed || {});
      if (res.parent) data[res.parent] = parentVal;
      for (const k of res.required || []) {
        if (!row.id && (data[k] === undefined || data[k] === null)) throw new HttpError(400, `Row ${i + 1}: ${res.cols[k]?.h || k} is required`);
        if (row.id && k in data && data[k] === null) throw new HttpError(400, `Row ${i + 1}: ${res.cols[k]?.h || k} is required`);
      }
      const keys = Object.keys(data);
      if (row.id) {
        if (keys.length) {
          const [r] = await conn.query(`UPDATE ${res.table} SET ${keys.map((k) => `\`${k}\` = ?`).join(', ')} WHERE id = ?${res.parent ? ` AND ${res.parent} = ?` : ''}`,
            [...keys.map((k) => data[k]), row.id, ...(res.parent ? [parentVal] : [])]);
          if (!r.affectedRows) throw new HttpError(404, `row ${row.id} not found`);
        }
        ids.push(Number(row.id));
      } else {
        const [r] = await conn.query(`INSERT INTO ${res.table} (${keys.map((k) => `\`${k}\``).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map((k) => data[k]));
        ids.push(r.insertId);
      }
    }
    if (res.afterSave === 'syncShipLocations') await db.syncShipLocations(conn);
  }).catch((e) => {
    if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Duplicate value: ' + e.sqlMessage.replace(/^Duplicate entry /, ''));
    if (e.code === 'ER_ROW_IS_REFERENCED_2') throw new HttpError(409, 'This row is still used by other records and cannot be deleted.');
    if (e.code === 'ER_NO_REFERENCED_ROW_2') throw new HttpError(400, 'A selected reference does not exist any more.');
    throw e;
  });
  return { ok: true, ids };
}

module.exports = { list, save, clean, HttpError };
