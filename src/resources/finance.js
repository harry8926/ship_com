const { ref } = require('./reference');

// fees, tax
exports.fees = {
  table: 'fees', module: 'fees', title: 'Fees', order: 't.fee_date, t.id', required: ['fee_type_id'],
  cols: {
    fee_date: { t: 'date', h: 'Date', w: 11 }, fee_type_id: { t: 'int', ref: ref('fee_types'), h: 'Fee type', w: 14 },
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 }, transaction_id: { t: 'int', ref: ref('transactions', 'sailing_no'), h: 'Sailing no.', w: 12 },
    direction: { t: 'enum', values: ['in', 'out'], h: 'In/Out', w: 7 }, cash: { t: 'num', h: 'Cash', w: 14, sum: true, fmt: '#,##0.00' }, note: { t: 'str', h: 'Note', w: 26 },
  },
  filters: { fee_type_id: { op: 'eq', cols: ['t.fee_type_id'] }, ship_id: { op: 'eq', cols: ['t.ship_id'] }, transaction_id: { op: 'eq', cols: ['t.transaction_id'] },
    from: { op: 'gte', cols: ['t.fee_date'] }, to: { op: 'lte', cols: ['t.fee_date'] }, note: { op: 'like', cols: ['t.note'] } },
};
exports.tax_payments = {
  table: 'tax_payments', module: 'tax', title: 'Tax payments', order: 't.pay_date, t.id',
  cols: { pay_date: { t: 'date', h: 'Date', w: 11 }, tax_kind: { t: 'str', h: 'Tax', w: 18 }, cash: { t: 'num', h: 'Cash', w: 14, sum: true, fmt: '#,##0.00' }, note: { t: 'str', h: 'Note', w: 30 } },
  filters: { year: { op: 'year', cols: ['t.pay_date'] }, tax_kind: { op: 'like', cols: ['t.tax_kind'] } },
};
exports.tax_plans = {
  table: 'tax_plans', module: 'tax', title: 'Tax plan by year', order: 't.plan_year, t.id', required: ['plan_year'],
  cols: { plan_year: { t: 'int', h: 'Year', w: 7 }, tax_kind: { t: 'str', h: 'Tax', w: 18 }, planned_cash: { t: 'num', h: 'Planned cash', w: 14, sum: true, fmt: '#,##0.00' }, note: { t: 'str', h: 'Note', w: 30 } },
  filters: { year: { op: 'eq', cols: ['t.plan_year'] } },
};
