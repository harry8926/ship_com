const { ref } = require('./reference');
const specs = require('../services/specs');

exports.employees = {
  table: 'employees', module: 'employees', title: 'Employees', order: 't.name, t.id',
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

// identity columns; the technical specification is JSON text in specs (see src/services/specs.js and spec_items)
exports.ships = {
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
