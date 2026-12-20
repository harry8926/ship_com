const { ref } = require('./reference');

exports.goods_categories = {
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

exports.goods = {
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
