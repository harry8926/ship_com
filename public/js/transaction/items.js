import { App } from '../core/app.js';
import { Util } from '../core/util.js';
import { Grid } from '../grid/grid.js';
import { TablePanel } from '../grid/table-panel.js';

const roundTo = Util.roundTo;
const numberOrZero = Util.numberOrZero;
const F = App.fmt;

export function createItems({ parent, metadata, t, sel, lk }) {
  // goods & cash
  const items = new TablePanel({
    host: '#tab-items',
    resource: 'transaction_items',
    orderKey: 'seq',
    module: 'sailing',
    parentKey: 'transaction_id',
    parent,
    metadata,
    sumSelection: true,
    rowCheckboxes: true,
    exportTitle: () => `Transaction ${t.ship_name} ${t.sailing_no}`,
    columns: [
      { key: 'seq', title: 'No.', type: 'int', width: 45 },
      {
        key: 'good_name',
        title: 'Name of good',
        width: 150,
        suggest: Grid.goods({ name: 'good_name', standard: 'standard', unit: 'unit', price: 'price' }),
      },
      { key: 'item_date', title: 'Date', type: 'date' },
      { key: 'unit', title: 'Unit', width: 55 },
      { key: 'standard', title: 'Standard', width: 90 },
      { key: 'quantity', title: 'Quantity', type: 'number', decimals: 3, sum: true, width: 90 },
      { key: 'price', title: 'Price', type: 'number', width: 90 },
      { key: 'cash', title: 'Cash', type: 'number', sum: true, width: 110 },
      {
        key: 'direction',
        title: 'In/Out',
        type: 'select',
        options: [
          { v: 'in', l: 'in' },
          { v: 'out', l: 'out' },
        ],
        width: 60,
      },
      { key: 'settlement_id', title: 'Settlement', type: 'select', options: sel(lk.settlement), width: 110 },
      { key: 'business_id', title: 'Business', type: 'select', options: sel(lk.business), width: 110 },
      { key: 'subject_id', title: 'Subject', type: 'select', options: sel(lk.subject), width: 110 },
      { key: 'note', title: 'Note', width: 140 },
    ],
    newRow: () => {
      const rows = items.grid.rows,
        last = rows[rows.length - 1] || {};
      return {
        item_date: last.item_date || t.begin_date || App.today(),
        unit: last.unit || 't',
        direction: last.direction || 'in',
        settlement_id: last.settlement_id ?? null,
        business_id: last.business_id ?? null,
        subject_id: last.subject_id ?? null,
      };
    },
    onChange: (row, key) => {
      if (row && (key === 'quantity' || key === 'price')) {
        items.grid.setValue(row, 'cash', roundTo(numberOrZero(row.quantity) * numberOrZero(row.price), 2));
      }
      inOut();
    },
    onLoad: inOut,
    onSelect: inOut,
  });
  const io = document.createElement('div');
  io.className = 'muted transaction-io';
  document.getElementById('tab-items').appendChild(io);
  function inOut() {
    let i = 0,
      o = 0;
    items.grid.footerRows().forEach((r) => {
      if (r.direction === 'out') o += numberOrZero(r.cash);
      else if (r.direction === 'in') i += numberOrZero(r.cash);
    });
    io.innerHTML = `Cash in: <b class="pos">${F(i)}</b> &nbsp; Cash out: <b class="neg">${F(o)}</b> &nbsp; Net: <b>${F(
      i - o,
    )}</b> &nbsp;·&nbsp; Quantity × price = cash is calculated automatically. Tab / Enter → next cell; after the last cell a new row is added.`;
  }

  return items;
}
