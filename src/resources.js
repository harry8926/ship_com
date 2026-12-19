// Declarative table resources. One definition drives list/search, bulk save, xlsx and docx export.
// Column types: str, text, int, num, date, datetime, bool, enum.  ref = lookup table for labels in exports.
const R = {};
const { HttpError } = require('./crud');
const specs = require('./specs');
const materialLedger = require('./material-ledger');
const ref = (table, label = 'name') => ({ table, label });

R.employees = {
  table: 'employees', module: 'employees', title: 'Employees', order: 't.name',
  required: ['name'],
  cols: {
    name: { t: 'str', h: 'Name', w: 20 },
    birthday: { t: 'date', h: 'Birthday', w: 12 },
    gender: { t: 'enum', values: ['M', 'F'], h: 'Gender', w: 7 },
    department_id: { t: 'int', ref: ref('departments'), h: 'Department', w: 16 },
    home_phone: { t: 'str', h: 'Home phone', w: 15 },
    mobile: { t: 'str', h: 'Smart phone', w: 15 },
    address: { t: 'str', h: 'Address', w: 30 },
    region: { t: 'str', h: 'Region', w: 14 },
    prev_job: { t: 'str', h: 'Previous job', w: 20 },
    job_role: { t: 'str', h: 'Job role', w: 16 },
    role_id: { t: 'int', ref: ref('marine_roles'), h: 'Marine role', w: 16 },
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 },
    nationality: { t: 'str', h: 'Nationality', w: 12 },
    birthplace: { t: 'str', h: 'Place of birth', w: 14 },
    passport_no: { t: 'str', h: 'Passport no.', w: 14 },
    seaman_book_no: { t: 'str', h: "Seaman's book no.", w: 16 },
    visible: { t: 'bool', h: 'Visible', w: 8 },
    note: { t: 'str', h: 'Note', w: 20 },
    photo: { t: 'str', h: 'Photo', readonly: true, export: false },
  },
  filters: {
    name: { op: 'like', cols: ['t.name'] }, department_id: { op: 'eq', cols: ['t.department_id'] },
    region: { op: 'like', cols: ['t.region'] }, address: { op: 'like', cols: ['t.address'] },
    job_role: { op: 'like', cols: ['t.job_role'] }, prev_job: { op: 'like', cols: ['t.prev_job'] },
    phone: { op: 'like', cols: ['t.home_phone', 't.mobile'] }, gender: { op: 'eq', cols: ['t.gender'] },
    ship_id: { op: 'eq', cols: ['t.ship_id'] }, role_id: { op: 'eq', cols: ['t.role_id'] },
    visible: { op: 'eq', cols: ['t.visible'] },
    q: { op: 'like', cols: ['t.name', '(SELECT dd.name FROM departments dd WHERE dd.id = t.department_id)', 't.region', 't.address', 't.job_role', 't.mobile', 't.home_phone'] },
  },
};

// identity columns; the technical specification is JSON text in specs (see src/specs.js and spec_items)
R.ships = {
  table: 'ships', module: 'certificates', title: 'Ships – technical specification', order: 't.sort_order, t.id',
  required: ['name'], afterSave: 'syncShipLocations', beforeSave: specs.beforeShipsSave,
  cols: {
    name: { t: 'str', h: 'Ship name', w: 16 }, imo: { t: 'str', h: 'IMO', w: 10 }, call_sign: { t: 'str', h: 'Call sign', w: 10 },
    mmsi: { t: 'str', h: 'MMSI', w: 11 }, flag: { t: 'str', h: 'Flag', w: 10 }, port_of_registry: { t: 'str', h: 'Port of registry', w: 14 },
    specs: { t: 'text', h: 'Specification', export: false },
    sort_order: { t: 'int', h: 'Order', w: 6 }, note: { t: 'str', h: 'Note', w: 20 },
  },
  // exports show one column per specification item instead of the JSON text
  async exportExtra(columns, rows, db) {
    const items = await db.q('SELECT abbrev, name, unit, kind FROM spec_items ORDER BY sort_order, id');
    const extra = items.map((it) => ({
      key: `spec_${it.abbrev}`, h: `${it.name}${it.unit ? ` (${it.unit})` : ''}`, t: it.kind === 'number' ? 'num' : it.kind === 'date' ? 'date' : 'str', w: 12,
    }));
    const at = columns.findIndex((c) => c.key === 'sort_order');
    const cols = [...columns.slice(0, at), ...extra, ...columns.slice(at)];
    const out = rows.map((r) => {
      const v = specs.parse(r.specs);
      return { ...r, ...Object.fromEntries(items.map((it) => [`spec_${it.abbrev}`, v[it.abbrev] ?? null])) };
    });
    return { columns: cols, rows: out };
  },
};

const modeCols = { code: { t: 'str', h: 'ID / code', w: 12 }, name: { t: 'str', h: 'Name', w: 24 }, sort_order: { t: 'int', h: 'Order', w: 7 }, note: { t: 'str', h: 'Note', w: 30 } };
R.settlement_modes = { table: 'settlement_modes', module: 'settings', title: 'Settlement modes', order: 't.sort_order, t.id', required: ['name'], cols: modeCols };
R.business_modes = { table: 'business_modes', module: 'settings', title: 'Business modes', order: 't.sort_order, t.id', required: ['name'], cols: modeCols };
R.subject_modes = { table: 'subject_modes', module: 'settings', title: 'Subject modes', order: 't.sort_order, t.id', required: ['name'], cols: modeCols };
R.departments = { table: 'departments', module: 'settings', title: 'Departments', order: 't.sort_order, t.name', required: ['name'], cols: modeCols };
R.fee_types = {
  table: 'fee_types', module: 'fees', title: 'Fee types and basic balance', order: 't.sort_order, t.id', required: ['name'],
  cols: { code: { t: 'str', h: 'Code', w: 10 }, name: { t: 'str', h: 'Fee type', w: 20 }, opening_balance: { t: 'num', h: 'Basic balance', w: 14, sum: true },
    balance_date: { t: 'date', h: 'Balance date', w: 12 }, sort_order: { t: 'int', h: 'Order', w: 6 }, note: { t: 'str', h: 'Note', w: 24 } },
};
R.cert_types = {
  table: 'cert_types', module: 'settings', title: 'Certificate types', order: "t.kind, t.sort_order, t.id", required: ['name', 'kind'],
  cols: { kind: { t: 'enum', values: ['ship', 'marine'], h: 'For', w: 8 }, name: { t: 'str', h: 'Certificate type', w: 32 },
    sort_order: { t: 'int', h: 'Showing order', w: 8 }, note: { t: 'str', h: 'Note', w: 24 } },
  filters: { kind: { op: 'eq', cols: ['t.kind'] } },
};
R.spec_items = {
  table: 'spec_items', module: 'settings', title: 'Specification items', order: 't.sort_order, t.id', required: ['abbrev', 'name', 'kind'],
  beforeSave: specs.beforeItemsSave,
  cols: {
    abbrev: { t: 'str', h: 'Abbreviation', w: 12, max: 30 }, name: { t: 'str', h: 'Name', w: 26 }, unit: { t: 'str', h: 'Unit', w: 8, max: 20 },
    kind: { t: 'enum', values: ['text', 'number', 'date'], h: 'Type', w: 9 }, grp: { t: 'str', h: 'Group', w: 14, max: 60 },
    sort_order: { t: 'int', h: 'Order', w: 7 }, note: { t: 'str', h: 'Note', w: 24 },
  },
};
R.marine_roles = {
  table: 'marine_roles', module: 'sailing', title: 'Normal salary by marine role', order: 't.sort_order, t.id', required: ['name'],
  cols: { name: { t: 'str', h: 'Marine role', w: 20 }, monthly_salary: { t: 'num', h: 'Monthly salary', w: 14 }, sort_order: { t: 'int', h: 'Order', w: 6 }, note: { t: 'str', h: 'Note', w: 24 } },
};
R.locations = {
  table: 'locations', module: 'materials', title: 'Stores', order: "t.kind DESC, t.name", required: ['name'], where: "t.kind = 'store'",
  fixed: { kind: 'store' },
  cols: { name: { t: 'str', h: 'Store', w: 20 }, note: { t: 'str', h: 'Note', w: 30 } },
};

// ---------------------------------------------------------------- sailing
R.transactions = {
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

R.transaction_items = {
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
R.transaction_crew = {
  table: 'transaction_crew', module: 'sailing', title: 'Crew and salary of the sailing', parent: 'transaction_id', beforeSave: saveTransactionHeader, order: 't.sort_order, t.id', required: ['employee_id'],
  cols: {
    employee_id: { t: 'int', ref: ref('employees'), h: 'Marine', w: 18 }, role_id: { t: 'int', ref: ref('marine_roles'), h: 'Role', w: 15 },
    begin_date: { t: 'date', h: 'Begin', w: 11 }, end_date: { t: 'date', h: 'End', w: 11 }, days: { t: 'int', h: 'Days', w: 6, sum: true },
    monthly_salary: { t: 'num', h: 'Monthly salary', w: 12, fmt: '#,##0.00' }, bonus: { t: 'num', h: 'Bonus', w: 10, sum: true, fmt: '#,##0.00' },
    deduction: { t: 'num', h: 'Deduction', w: 10, sum: true, fmt: '#,##0.00' }, amount: { t: 'num', h: 'Salary amount', w: 13, sum: true, fmt: '#,##0.00' },
    sort_order: { t: 'int', h: 'Order', w: 6 }, note: { t: 'str', h: 'Note', w: 14 },
  },
};
R.transaction_budget = {
  table: 'transaction_budget', module: 'sailing', title: 'Budget of the transaction', parent: 'transaction_id', beforeSave: saveTransactionHeader, order: 't.sort_order, t.direction, t.id',
  cols: {
    sort_order: { t: 'int', export: false },
    direction: { t: 'enum', values: ['in', 'out'], h: 'Income/Expense', w: 10 }, subject_id: { t: 'int', ref: ref('subject_modes'), h: 'Subject', w: 15 },
    item: { t: 'str', h: 'Budget item', w: 22 }, planned_amount: { t: 'num', h: 'Planned amount', w: 14, sum: true, fmt: '#,##0.00' }, note: { t: 'str', h: 'Note', w: 20 },
  },
};

// ---------------------------------------------------------------- certificates
const certCols = (owner) => ({
  ...owner,
  type_id: { t: 'int', ref: ref('cert_types'), h: 'Certificate type', w: 24 }, name: { t: 'str', h: 'Certificate name', w: 22 },
  number: { t: 'str', h: 'Number', w: 14 }, issuer: { t: 'str', h: 'Issued by', w: 16 },
  issue_date: { t: 'date', h: 'Issue date', w: 11 }, expire_date: { t: 'date', h: 'Expire date', w: 11 },
  sort_order: { t: 'int', h: 'Showing order', w: 8 }, note: { t: 'str', h: 'Note', w: 16 }, photo: { t: 'str', h: 'Photo', readonly: true, export: false },
});
R.ship_certs = {
  table: 'ship_certs', module: 'certificates', title: 'Ship certificates', required: ['ship_id'],
  order: 't.ship_id, COALESCE(ct.sort_order, 999), t.sort_order, t.id', joinOrder: 'LEFT JOIN cert_types ct ON ct.id = t.type_id',
  extraSelect: ["(SELECT GROUP_CONCAT(i.file ORDER BY i.sort_order, i.id SEPARATOR '|') FROM cert_images i WHERE i.ship_cert_id = t.id) AS images"],
  cols: certCols({ ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 } }),
  filters: { ship_id: { op: 'eq', cols: ['t.ship_id'] }, type_id: { op: 'eq', cols: ['t.type_id'] }, expiring: { op: 'expiring', cols: ['t.expire_date'] } },
};
R.marine_certs = {
  table: 'marine_certs', module: 'certificates', title: 'Marine certificates', required: ['employee_id'],
  order: 'e.name, COALESCE(ct.sort_order, 999), t.sort_order, t.id',
  joinOrder: 'LEFT JOIN cert_types ct ON ct.id = t.type_id LEFT JOIN employees e ON e.id = t.employee_id',
  extraSelect: ["(SELECT GROUP_CONCAT(i.file ORDER BY i.sort_order, i.id SEPARATOR '|') FROM cert_images i WHERE i.marine_cert_id = t.id) AS images"],
  cols: certCols({ employee_id: { t: 'int', ref: ref('employees'), h: 'Marine', w: 18 } }),
  filters: {
    employee_id: { op: 'eq', cols: ['t.employee_id'] }, type_id: { op: 'eq', cols: ['t.type_id'] },
    ship_id: { op: 'sql', sql: 't.employee_id IN (SELECT id FROM employees WHERE ship_id = ?)' },
    transaction_id: { op: 'sql', sql: 't.employee_id IN (SELECT employee_id FROM transaction_crew WHERE transaction_id = ?)' },
    expiring: { op: 'expiring', cols: ['t.expire_date'] },
  },
};

// ---------------------------------------------------------------- fees, tax
R.fees = {
  table: 'fees', module: 'fees', title: 'Fees', order: 't.fee_date, t.id', required: ['fee_type_id'],
  cols: {
    fee_date: { t: 'date', h: 'Date', w: 11 }, fee_type_id: { t: 'int', ref: ref('fee_types'), h: 'Fee type', w: 14 },
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 }, transaction_id: { t: 'int', ref: ref('transactions', 'sailing_no'), h: 'Sailing no.', w: 12 },
    direction: { t: 'enum', values: ['in', 'out'], h: 'In/Out', w: 7 }, cash: { t: 'num', h: 'Cash', w: 14, sum: true, fmt: '#,##0.00' }, note: { t: 'str', h: 'Note', w: 26 },
  },
  filters: { fee_type_id: { op: 'eq', cols: ['t.fee_type_id'] }, ship_id: { op: 'eq', cols: ['t.ship_id'] }, transaction_id: { op: 'eq', cols: ['t.transaction_id'] },
    from: { op: 'gte', cols: ['t.fee_date'] }, to: { op: 'lte', cols: ['t.fee_date'] }, note: { op: 'like', cols: ['t.note'] } },
};
R.tax_payments = {
  table: 'tax_payments', module: 'tax', title: 'Tax payments', order: 't.pay_date, t.id',
  cols: { pay_date: { t: 'date', h: 'Date', w: 11 }, tax_kind: { t: 'str', h: 'Tax', w: 18 }, cash: { t: 'num', h: 'Cash', w: 14, sum: true, fmt: '#,##0.00' }, note: { t: 'str', h: 'Note', w: 30 } },
  filters: { year: { op: 'year', cols: ['t.pay_date'] }, tax_kind: { op: 'like', cols: ['t.tax_kind'] } },
};
R.tax_plans = {
  table: 'tax_plans', module: 'tax', title: 'Tax plan by year', order: 't.plan_year, t.id', required: ['plan_year'],
  cols: { plan_year: { t: 'int', h: 'Year', w: 7 }, tax_kind: { t: 'str', h: 'Tax', w: 18 }, planned_cash: { t: 'num', h: 'Planned cash', w: 14, sum: true, fmt: '#,##0.00' }, note: { t: 'str', h: 'Note', w: 30 } },
  filters: { year: { op: 'eq', cols: ['t.plan_year'] } },
};

// ---------------------------------------------------------------- materials, oil, ship states
R.material_moves = {
  table: 'material_moves', module: 'materials', title: 'Materials', parent: 'kind', parentType: 'str', order: 't.move_date, t.id',
  beforeSave: materialLedger.prepareMovements,
  extraSelect: ['(SELECT w.id FROM material_wallet w WHERE w.move_id = t.id) AS wallet_id'],
  cols: {
    move_date: { t: 'date', h: 'Date', w: 11 }, material: { t: 'str', h: 'Material', w: 20 }, standard: { t: 'str', h: 'Standard', w: 12 },
    unit: { t: 'str', h: 'Unit', w: 7 }, quantity: { t: 'num', h: 'Quantity', w: 11, sum: true, fmt: '#,##0.000' },
    price: { t: 'num', h: 'Price', w: 11, fmt: '#,##0.00##' }, cash: { t: 'num', h: 'Cash', w: 13, fmt: '#,##0.00' },
    seller: { t: 'str', h: 'Seller / buyer', w: 16 },
    currency: { t: 'enum', values: materialLedger.CURRENCIES, h: 'Currency', w: 10 },
    exchange_rate: { t: 'num', h: 'USD per unit', w: 13, fmt: '0.00000000' },
    from_loc_id: { t: 'int', ref: ref('locations'), h: 'From', w: 14 }, to_loc_id: { t: 'int', ref: ref('locations'), h: 'To', w: 14 },
    note: { t: 'str', h: 'Note', w: 18 },
  },
  filters: { from: { op: 'gte', cols: ['t.move_date'] }, to: { op: 'lte', cols: ['t.move_date'] }, material: { op: 'like', cols: ['t.material'] },
    loc_id: { op: 'sql', sql: '(t.from_loc_id = ? OR t.to_loc_id = ?)', n: 2 } },
};
R.material_exchange_rates = {
  table: 'material_exchange_rates', module: 'materials', title: 'Daily currency rates → USD',
  order: 't.rate_date DESC, t.currency', beforeSave: materialLedger.validateRates,
  cols: {
    rate_date: { t: 'date', h: 'Date' },
    currency: { t: 'enum', values: materialLedger.CURRENCIES.slice(1), h: 'Currency' },
    usd_rate: { t: 'num', h: 'USD per currency unit', fmt: '0.00000000' },
  },
};
R.oil_consumption = {
  table: 'oil_consumption', module: 'oil', title: 'Oil consumption', order: 't.log_date, t.id', required: ['ship_id'],
  cols: {
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 }, transaction_id: { t: 'int', ref: ref('transactions', 'sailing_no'), h: 'Sailing no.', w: 12 },
    log_date: { t: 'date', h: 'Date', w: 11 }, oil_type: { t: 'str', h: 'Oil type', w: 12 },
    rob_start: { t: 'num', h: 'ROB start (t)', w: 11, fmt: '#,##0.000' }, received: { t: 'num', h: 'Received (t)', w: 11, sum: true, fmt: '#,##0.000' },
    consumed: { t: 'num', h: 'Consumed (t)', w: 11, sum: true, fmt: '#,##0.000' }, rob_end: { t: 'num', h: 'ROB end (t)', w: 11, fmt: '#,##0.000' },
    running_hours: { t: 'num', h: 'Running hours', w: 10, sum: true }, distance_nm: { t: 'num', h: 'Distance (nm)', w: 10, sum: true }, note: { t: 'str', h: 'Note', w: 18 },
  },
  filters: { ship_id: { op: 'eq', cols: ['t.ship_id'] }, transaction_id: { op: 'eq', cols: ['t.transaction_id'] }, oil_type: { op: 'like', cols: ['t.oil_type'] },
    from: { op: 'gte', cols: ['t.log_date'] }, to: { op: 'lte', cols: ['t.log_date'] } },
};
R.ship_states = {
  table: 'ship_states', module: 'ships', title: 'Ship states', order: 't.state_time DESC, t.id DESC', required: ['ship_id', 'state_time', 'state'],
  cols: {
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 }, state_time: { t: 'datetime', h: 'Time', w: 17 },
    state: { t: 'enum', values: ['landing', 'sail_to_target', 'sail_to_origin', 'arrived_target', 'loading'], h: 'State', w: 15 },
    lat: { t: 'num', h: 'Latitude', w: 10 }, lon: { t: 'num', h: 'Longitude', w: 10 }, speed_kn: { t: 'num', h: 'Speed (kn)', w: 8 },
    course: { t: 'num', h: 'Course', w: 7 }, port: { t: 'str', h: 'Port / target', w: 16 }, note: { t: 'str', h: 'Note', w: 20 },
  },
  filters: { ship_id: { op: 'eq', cols: ['t.ship_id'] }, from: { op: 'gte', cols: ['DATE(t.state_time)'] }, to: { op: 'lte', cols: ['DATE(t.state_time)'] } },
};

R.calendar_events = {
  table: 'calendar_events',
  module: 'calendar',
  title: 'Calendar',
  order: 't.start_time, t.id',
  required: ['title', 'start_time'],
  cols: {
    title: { t: 'str', max: 200, h: 'Title', w: 24 },
    kind: { t: 'enum', values: ['meeting', 'sailing', 'maintenance', 'inspection', 'crew', 'holiday', 'other'], h: 'Kind', w: 12 },
    start_time: { t: 'datetime', h: 'Start', w: 17 },
    end_time: { t: 'datetime', h: 'End', w: 17 },
    all_day: { t: 'bool', h: 'All day', w: 8 },
    visibility: { t: 'enum', values: ['public', 'private'], h: 'Visibility' },
    recurrence: { t: 'enum', values: ['once', 'daily', 'weekly', 'monthly', 'yearly'], h: 'Repeats' },
    reminder_minutes: { t: 'int', h: 'Reminder (min)' },
    created_by: { t: 'int', export: false },
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 },
    location: { t: 'str', max: 200, h: 'Location', w: 16 },
    note: { t: 'str', max: 1000, h: 'Note', w: 30 },
  },
  filters: {
    // events that overlap the period [from, to]
    from: { op: 'sql', sql: "(t.recurrence <> 'once' OR COALESCE(t.end_time, t.start_time) >= ?)" },
    to: { op: 'sql', sql: 't.start_time < DATE_ADD(?, INTERVAL 1 DAY)' },
    ship_id: { op: 'eq', cols: ['t.ship_id'] },
    kind: { op: 'eq', cols: ['t.kind'] },
    q: { op: 'like', cols: ['t.title', 't.location', 't.note'] },
  },
};

R.goods_categories = {
  table: 'goods_categories',
  module: 'goods',
  title: 'Goods categories',
  order: 't.sort_order, t.name',
  required: ['name'],
  cols: {
    name: { t: 'str', max: 100, h: 'Category', w: 22 },
    sort_order: { t: 'int', h: 'Order', w: 7 },
    note: { t: 'str', h: 'Note', w: 30 },
  },
  extraSelect: ['(SELECT COUNT(*) FROM goods g WHERE g.category_id = t.id) AS goods_count'],
};

R.goods = {
  table: 'goods',
  module: 'goods',
  title: 'Goods',
  order: 't.name, t.standard, t.id',
  required: ['name'],
  cols: {
    category_id: { t: 'int', ref: ref('goods_categories'), h: 'Category', w: 18 },
    name: { t: 'str', max: 150, h: 'Name', w: 24 },
    standard: { t: 'str', max: 100, h: 'Standard', w: 14 },
    unit: { t: 'str', max: 20, h: 'Unit', w: 7 },
    price: { t: 'num', h: 'Price', w: 12, fmt: '#,##0.00##' },
    note: { t: 'str', h: 'Note', w: 24 },
  },
  filters: {
    category_id: { op: 'eq', cols: ['t.category_id'] },
    uncategorised: { op: 'sql', sql: '(? = 1 AND t.category_id IS NULL)' },
    q: { op: 'like', cols: ['t.name', 't.standard', 't.unit', 't.note'] },
  },
};

for (const [name, r] of Object.entries(R)) r.name = name;
module.exports = R;
