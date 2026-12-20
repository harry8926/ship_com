const { ref } = require('./reference');
const materialLedger = require('../services/material-ledger');

// materials, oil, ship states
exports.material_moves = {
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
exports.material_exchange_rates = {
  table: 'material_exchange_rates', module: 'materials', title: 'Daily currency rates → USD',
  order: 't.rate_date DESC, t.currency', beforeSave: materialLedger.validateRates,
  cols: {
    rate_date: { t: 'date', h: 'Date' },
    currency: { t: 'enum', values: materialLedger.CURRENCIES.slice(1), h: 'Currency' },
    usd_rate: { t: 'num', h: 'USD per currency unit', fmt: '0.00000000' },
  },
};
