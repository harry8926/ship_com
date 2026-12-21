import { mountTickets } from './tickets.js';
import { App } from '../core/app.js';
import { Util } from '../core/util.js';
import { Grid } from '../grid/grid.js';
import { TablePanel } from '../grid/table-panel.js';
import { createAnalysis } from './analysis.js';
import { createMovements } from './movements.js';
import { createStockPicker } from './stock-picker.js';
import { createStock } from './stock.js';
import { mountMaterialWallet } from './wallet.js';

// Materials: buy, move between stores, out, consume (store → ship), stock, stores.
async function start() {
  const { MATERIAL_KINDS: KINDS } = Constants;
  await App.init('materials');
  const currencies = await App.api('/api/materials/currencies');
  let lk = await App.lookups();
  const currencyOptions = (codes) => codes.map((code) => ({ v: code, l: code === 'CNY' ? 'CNY (RMB)' : code }));
  const E = App.esc,
    F = App.fmt;
  const tableNumber = (value, maxDecimals = 2) => F(value, 0, { maxDecimals });
  const m = document.getElementById('main');
  const { from: first, to: lastDay } = Util.monthRange();
  m.innerHTML = `<h1>Materials</h1><div class="tabs" id="tabs">${Object.entries(KINDS)
    .map(([k, v]) => `<button data-tab="${k}">${v.title}</button>`)
    .join('')}
    <button data-tab="tickets">Tickets</button><button data-tab="analysis">Analysis</button><button data-tab="stock">Stock</button><button data-tab="stores">Stores</button>
    <button data-tab="rates">Daily currency</button><button data-tab="wallet">Wallet</button></div>
    <div class="card bar" id="fb"><label>From <input type="date" data-f="from" value="${first}"></label><label>To <input type="date" data-f="to" value="${lastDay}"></label>
      <label>Material <input data-f="material" size="12"></label><label>Store / ship <select data-f="loc_id" class="locsel"></select></label></div>
    ${[...Object.keys(KINDS), 'tickets', 'analysis', 'stock', 'stores', 'rates', 'wallet'].map((k) => `<div id="tab-${k}"></div>`).join('')}`;
  const fb = m.querySelector('#fb');
  const locOpts = () => lk.locations.map((l) => ({ v: l.id, l: (l.kind === 'ship' ? 'Ship · ' : 'Store · ') + l.name }));
  const locationOptions = () =>
    '<option value="">All</option>' +
    locOpts()
      .map((o) => `<option value="${o.v}">${E(o.l)}</option>`)
      .join('');
  const fillLoc = () =>
    m.querySelectorAll('.locsel').forEach((s) => {
      const v = s.value;
      s.innerHTML = locationOptions();
      s.value = v;
    });
  fillLoc();
  const fv = () => Object.fromEntries([...fb.querySelectorAll('[data-f]')].map((e) => [e.dataset.f, e.value]));
  const stockRows = (loc_id) => App.api('/api/materials/stock?' + App.qs({ loc_id }));

  const canEdit = App.can('materials', true);
  const stockContext = { fv, stockRows, tableNumber };
  const pickStock = createStockPicker({ ...stockContext, locationOptions });
  const panels = createMovements({
    pickStock,
    locOpts,
    getLocations: () => lk.locations,
    currencyOptions,
    currencies,
    fv,
    canEdit,
  });
  const stock = createStock(stockContext);
  const analysis = createAnalysis({ first, lastDay, fillLoc, tableNumber });
  const stores = new TablePanel({
    host: '#tab-stores',
    resource: 'locations',
    module: 'materials',
    title: 'Stores (ships are added automatically)',
    afterSave: async () => {
      lk = await App.lookups(true);
      fillLoc();
    },
    columns: [
      { key: 'name', title: 'Store', width: 200 },
      { key: 'note', title: 'Note', width: 300 },
    ],
  });
  panels.stores = stores;
  const rateHost = m.querySelector('#tab-rates');
  rateHost.innerHTML =
    '<p class="muted">Enter the number of USD per unit of foreign currency. Each saved movement keeps the rate for its date.</p>';
  panels.rates = new TablePanel({
    host: rateHost,
    resource: 'material_exchange_rates',
    module: 'materials',
    newRow: () => ({ rate_date: App.today() }),
    columns: [
      { key: 'rate_date', title: 'Date', type: 'date' },
      { key: 'currency', title: 'Currency', type: 'select', options: currencyOptions(currencies.filter((code) => code !== 'USD')) },
      { key: 'usd_rate', title: 'USD per currency unit', type: 'number', decimals: 8, trimZeros: true },
    ],
  });

  let cur = null;
  let wallet, tickets;
  const loaded = new Set();
  fb.addEventListener('change', () => {
    if (panels[cur] && cur !== 'stores') panels[cur].load(true);
    else if (cur === 'stock') stock().catch(App.fail);
    loaded.clear();
    loaded.add(cur);
  });
  App.tabs(m.querySelector('#tabs'), (n) => {
    cur = n;
    fb.classList.toggle('hidden', ['tickets', 'stores', 'analysis', 'rates', 'wallet'].includes(n));
    Grid.active = panels[n] || null;
    if (n === 'tickets') {
      tickets ||= mountTickets(m.querySelector('#tab-tickets'), canEdit, () => lk);
      tickets.show();
    } else if (n === 'stock') stock().catch(App.fail);
    else if (n === 'analysis') analysis().catch(App.fail);
    else if (n === 'wallet') {
      wallet ||= mountMaterialWallet(m.querySelector('#tab-wallet'), {
        from: first,
        to: lastDay,
        canEdit,
        movementRow(direction, id) {
          const grid = panels[direction === 'in' ? 'out' : 'buy'].grid;
          return { grid, row: grid.rows.find((row) => row.id === id) };
        },
      });
      wallet.refresh().catch(App.fail);
    } else if (!loaded.has(n)) {
      loaded.add(n);
      panels[n].load();
    }
  });
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
