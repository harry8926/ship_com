const { ref } = require('./reference');
const { HttpError } = require('../http/error');

// sailing
exports.transactions = {
  table: 'transactions', module: 'sailing', title: 'Sailing transactions', order: 't.begin_date, t.sailing_no', required: ['ship_id', 'year', 'sailing_no'],
  cols: {
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 }, year: { t: 'int', h: 'Year', w: 7 },
    sailing_no: { t: 'str', h: 'Sailing no.', w: 14 }, status: { t: 'enum', values: ['planned', 'sailing', 'finished'], h: 'Status', w: 10 },
    begin_date: { t: 'date', h: 'Begin', w: 12 }, end_date: { t: 'date', h: 'End', w: 12 },
    origin: { t: 'str', h: 'From', w: 14 }, destination: { t: 'str', h: 'To', w: 14 }, cargo: { t: 'str', h: 'Cargo', w: 14 }, note: { t: 'str', h: 'Note', w: 20 },
  },
  filters: { ship_id: { op: 'eq', cols: ['t.ship_id'] }, year: { op: 'eq', cols: ['t.year'] }, status: { op: 'eq', cols: ['t.status'] } },
};
// Save only changed header fields, in the same transaction as the active grid.
async function saveTransactionHeader(conn, { parent, metadata }) {
  if (metadata === undefined) return;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new HttpError(400, 'Invalid transaction details');
  const keys = Object.keys(metadata);
  if (!keys.length) return;
  if (keys.some((key) => !/^metadata[1-8]$/.test(key) || typeof metadata[key] !== 'string' || metadata[key].length > 500)) {
    throw new HttpError(400, 'Expected metadata1 through metadata8 with up to 500 characters each');
  }
  const values = keys.map((key) => metadata[key] || null);
  const [result] = await conn.query(`UPDATE transactions SET ${keys.map((key) => key + ' = ?').join(', ')} WHERE id = ?`, [...values, parent]);
  if (!result.affectedRows) throw new HttpError(404, 'Transaction not found');
}

exports.transaction_items = {
  table: 'transaction_items', module: 'sailing', title: 'Transaction – goods and cash', parent: 'transaction_id', beforeSave: saveTransactionHeader, order: 't.seq, t.id',
  cols: {
    seq: { t: 'int', h: 'No.', w: 5 }, good_name: { t: 'str', h: 'Name of good', w: 18 }, item_date: { t: 'date', h: 'Date', w: 11 },
    unit: { t: 'str', h: 'Unit', w: 7 }, standard: { t: 'str', h: 'Standard', w: 12 },
    quantity: { t: 'num', h: 'Quantity', w: 11, sum: true, fmt: '#,##0.000' }, price: { t: 'num', h: 'Price', w: 11, fmt: '#,##0.00##' },
    cash: { t: 'num', h: 'Cash', w: 14, sum: true, fmt: '#,##0.00' }, direction: { t: 'enum', values: ['in', 'out'], h: 'In/Out', w: 7 },
    settlement_id: { t: 'int', ref: ref('settlement_modes'), h: 'Settlement', w: 13 }, business_id: { t: 'int', ref: ref('business_modes'), h: 'Business', w: 13 },
    subject_id: { t: 'int', ref: ref('subject_modes'), h: 'Subject', w: 13 }, note: { t: 'str', h: 'Note', w: 16 },
  },
};
exports.transaction_crew = {
  table: 'transaction_crew', module: 'sailing', title: 'Crew and salary of the sailing', parent: 'transaction_id', beforeSave: saveTransactionHeader, order: 't.sort_order, t.id', required: ['employee_id'],
  cols: {
    employee_id: { t: 'int', ref: ref('employees'), h: 'Marine', w: 18 }, role_id: { t: 'int', ref: ref('marine_roles'), h: 'Role', w: 15 },
    begin_date: { t: 'date', h: 'Begin', w: 11 }, end_date: { t: 'date', h: 'End', w: 11 }, days: { t: 'int', h: 'Days', w: 6, sum: true },
    monthly_salary: { t: 'num', h: 'Monthly salary', w: 12, fmt: '#,##0.00' }, bonus: { t: 'num', h: 'Bonus', w: 10, sum: true, fmt: '#,##0.00' },
    deduction: { t: 'num', h: 'Deduction', w: 10, sum: true, fmt: '#,##0.00' }, amount: { t: 'num', h: 'Salary amount', w: 13, sum: true, fmt: '#,##0.00' },
    sort_order: { t: 'int', h: 'Order', w: 6 }, note: { t: 'str', h: 'Note', w: 14 },
  },
};
exports.transaction_budget = {
  table: 'transaction_budget', module: 'sailing', title: 'Budget of the transaction', parent: 'transaction_id', beforeSave: saveTransactionHeader, order: 't.sort_order, t.direction, t.id',
  cols: {
    sort_order: { t: 'int', export: false },
    direction: { t: 'enum', values: ['in', 'out'], h: 'Income/Expense', w: 10 }, subject_id: { t: 'int', ref: ref('subject_modes'), h: 'Subject', w: 15 },
    item: { t: 'str', h: 'Budget item', w: 22 }, planned_amount: { t: 'num', h: 'Planned amount', w: 14, sum: true, fmt: '#,##0.00' }, note: { t: 'str', h: 'Note', w: 20 },
  },
};
