import { App } from '../core/app.js';
import { Util } from '../core/util.js';
import { Grid } from '../grid/grid.js';
import { TablePanel } from '../grid/table-panel.js';

const E = App.esc;
const roundTo = Util.roundTo;
const numberOrZero = Util.numberOrZero;

export function createMovements({ pickStock, locOpts, getLocations, currencyOptions, currencies, fv, canEdit }) {
  const { MATERIAL_KINDS: KINDS } = Constants;
  const panels = {};
  const addFromStock = Object.assign(document.createElement('button'), {
    type: 'button',
    innerHTML: `${App.icon('plus')}Add from stock`,
    onclick: () => pickStock(panels.out.grid),
  });
  for (const [kind, K] of Object.entries(KINDS)) {
    const host = document.getElementById('tab-' + kind);
    const ships = () => locOpts().filter((o) => getLocations().find((l) => l.id === o.v).kind === 'ship');
    const stores = () => locOpts().filter((o) => getLocations().find((l) => l.id === o.v).kind === 'store');
    const catalog = Grid.goods({ name: 'material', standard: 'standard', unit: 'unit', price: 'price' });
    const suggest = {
      ...catalog,
      pick: (good, row) => {
        const values = catalog.pick(good);
        if (row.currency && row.currency !== 'USD') delete values.price;
        return values;
      },
    };
    const cols = [
      { key: 'move_date', title: 'Date', type: 'date' },
      { key: 'material', title: 'Material name', width: 160, suggest },
      { key: 'standard', title: 'Standard', width: 100 },
      { key: 'unit', title: 'Unit', width: 55 },
      { key: 'quantity', title: 'Quantity', type: 'number', decimals: 3, trimZeros: true, sum: true, width: 90 },
      { key: 'price', title: 'Price', type: 'number', trimZeros: true, width: 90 },
      { key: 'cash', title: 'Cash', type: 'number', trimZeros: true, sum: kind === 'consume', width: 110 },
    ];
    if (kind !== 'consume')
      cols.push(
        { key: 'currency', title: 'Currency', type: 'select', options: currencyOptions(currencies), width: 95 },
        { key: 'exchange_rate', title: 'Saved USD rate', type: 'number', decimals: 8, trimZeros: true, readOnly: true, width: 110 },
      );
    if (K.seller) cols.push({ key: 'seller', title: K.seller, width: 130 });
    if (K.from)
      cols.push({
        key: 'from_loc_id',
        title: K.from,
        type: 'select',
        options: () => (kind === 'consume' ? stores() : locOpts()),
        width: 130,
      });
    if (K.to)
      cols.push({ key: 'to_loc_id', title: K.to, type: 'select', options: () => (kind === 'consume' ? ships() : locOpts()), width: 130 });
    if (kind === 'buy' || kind === 'out')
      cols.push({
        key: 'wallet_id',
        title: 'Wallet',
        type: 'readonly',
        width: 100,
        render: (row) => (row.wallet_id ? `Posted #${E(row.wallet_id)}` : '–'),
      });
    cols.push({ key: 'note', title: 'Note', width: 180 });
    panels[kind] = new TablePanel({
      host,
      resource: 'material_moves',
      module: 'materials',
      canEdit,
      parentKey: 'kind',
      parent: () => kind,
      params: fv,
      columns: cols,
      extra: kind === 'out' && canEdit ? addFromStock : null,
      exportTitle: () => `Materials – ${K.title}`,
      newRow: () => {
        const rows = panels[kind].grid.rows,
          last = rows[rows.length - 1] || {};
        const def = stores()[0]?.v ?? null;
        return {
          move_date: last.move_date || App.today(),
          unit: last.unit || null,
          seller: last.seller || null,
          currency: last.currency || 'USD',
          from_loc_id: K.from ? last.from_loc_id ?? def : null,
          to_loc_id: K.to ? last.to_loc_id ?? (kind === 'move' || kind === 'consume' ? null : def) : null,
        };
      },
      onChange: (row, key) => {
        if (row && (key === 'quantity' || key === 'price')) {
          panels[kind].grid.setValue(row, 'cash', roundTo(numberOrZero(row.quantity) * numberOrZero(row.price), 2));
        }
      },
    });
    const h = document.createElement('p');
    h.className = 'muted';
    h.textContent = K.help + ' Quantity × price = cash.';
    host.appendChild(h);
  }

  return panels;
}
