const { HttpError } = require('../http/error');
const specs = require('../services/specs');

const modeCols = { code: { t: 'str', h: 'ID / code', w: 12 }, name: { t: 'str', h: 'Name', w: 24 }, sort_order: { t: 'int', h: 'Order', w: 7 }, note: { t: 'str', h: 'Note', w: 30 } };
exports.settlement_modes = { table: 'settlement_modes', module: 'settings', title: 'Settlement modes', order: 't.sort_order, t.id', required: ['name'], cols: modeCols };
exports.business_modes = { table: 'business_modes', module: 'settings', title: 'Business modes', order: 't.sort_order, t.id', required: ['name'], cols: modeCols };
exports.subject_modes = { table: 'subject_modes', module: 'settings', title: 'Subject modes', order: 't.sort_order, t.id', required: ['name'], cols: modeCols };
exports.departments = { table: 'departments', module: 'settings', title: 'Departments', order: 't.sort_order, t.name', required: ['name'], cols: modeCols };
exports.fee_types = {
  table: 'fee_types', module: 'fees', title: 'Fee types and basic balance', order: 't.sort_order, t.id', required: ['name'],
  cols: { code: { t: 'str', h: 'Code', w: 10 }, name: { t: 'str', h: 'Fee type', w: 20 }, opening_balance: { t: 'num', h: 'Basic balance', w: 14, sum: true },
    balance_date: { t: 'date', h: 'Balance date', w: 12 }, sort_order: { t: 'int', h: 'Order', w: 6 }, note: { t: 'str', h: 'Note', w: 24 } },
};
exports.cert_types = {
  table: 'cert_types', module: 'settings', title: 'Certificate types', order: "t.kind, t.sort_order, t.id", required: ['name', 'kind'],
  cols: { kind: { t: 'enum', values: ['ship', 'marine'], h: 'For', w: 8 }, name: { t: 'str', h: 'Certificate type', w: 32 },
    sort_order: { t: 'int', h: 'Showing order', w: 8 }, note: { t: 'str', h: 'Note', w: 24 } },
  filters: { kind: { op: 'eq', cols: ['t.kind'] } },
};
exports.spec_items = {
  table: 'spec_items', module: 'settings', title: 'Specification items', order: 't.sort_order, t.id', required: ['abbrev', 'name', 'kind'],
  beforeSave: specs.beforeItemsSave,
  cols: {
    abbrev: { t: 'str', h: 'Abbreviation', w: 12, max: 30 }, name: { t: 'str', h: 'Name', w: 26 }, unit: { t: 'str', h: 'Unit', w: 8, max: 20 },
    kind: { t: 'enum', values: ['text', 'number', 'date'], h: 'Type', w: 9 }, grp: { t: 'str', h: 'Group', w: 14, max: 60 },
    sort_order: { t: 'int', h: 'Order', w: 7 }, note: { t: 'str', h: 'Note', w: 24 },
  },
};
exports.marine_roles = {
  table: 'marine_roles', module: 'sailing', title: 'Normal salary by marine role', order: 't.sort_order, t.id', required: ['name'],
  cols: { name: { t: 'str', h: 'Marine role', w: 20 }, monthly_salary: { t: 'num', h: 'Monthly salary', w: 14 }, sort_order: { t: 'int', h: 'Order', w: 6 }, note: { t: 'str', h: 'Note', w: 24 } },
};
exports.locations = {
  table: 'locations', module: 'materials', title: 'Stores', order: "t.kind DESC, t.name", required: ['name'], where: "t.kind = 'store'",
  fixed: { kind: 'store' },
  cols: { name: { t: 'str', h: 'Store', w: 20 }, note: { t: 'str', h: 'Note', w: 30 } },
};

exports.ports = {
  table: 'ports', module: 'settings', title: 'Ports', order: 't.name, t.id',
  required: ['name', 'longitude', 'latitude'],
  cols: {
    name: { t: 'str', h: 'Port name', max: 200, w: 32 },
    longitude: { t: 'num', h: 'Longitude', fmt: '0.0#####', w: 16 },
    latitude: { t: 'num', h: 'Latitude', fmt: '0.0#####', w: 16 },
  },
  beforeSave(conn, { rows }) {
    for (const [i, row] of rows.entries()) {
      for (const [key, limit] of [['longitude', 180], ['latitude', 90]]) {
        if (row[key] === undefined) continue;
        const value = Number(row[key]);
        if (!Number.isFinite(value) || Math.abs(value) > limit)
          throw new HttpError(400, `Row ${i + 1} needs a ${key} between -${limit} and ${limit}`);
      }
    }
  },
};
