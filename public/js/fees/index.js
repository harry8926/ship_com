import { App } from '../core/app.js';
import { Grid } from '../grid/grid.js';
import { TablePanel } from '../grid/table-panel.js';

// Fees: 6 fee types with basic (opening) balance, fee records, balance per type.
async function start() {
  await App.init('fees');
  const lk = await App.lookups();
  const E = App.esc,
    F = App.fmt;
  const m = document.getElementById('main');
  m.innerHTML = `<h1>Fees</h1><div class="tabs" id="tabs"><button data-tab="fees">Fees</button><button data-tab="types">Fee types &amp; basic balance</button><button data-tab="bal">Balance</button></div>
    <div id="tab-fees"><div class="card bar" id="fb">
      <label>Fee type <select data-f="fee_type_id"><option value="">all</option>${lk.feeTypes
        .map((f) => `<option value="${f.id}">${E(f.name)}</option>`)
        .join('')}</select></label>
      <label>Ship <select data-f="ship_id"><option value="">all</option>${lk.ships
        .map((s) => `<option value="${s.id}">${E(s.name)}</option>`)
        .join('')}</select></label>
      <label>From <input type="date" data-f="from"></label><label>To <input type="date" data-f="to"></label>
      <label>Note <input data-f="note" size="12"></label></div><div id="ft"></div></div>
    <div id="tab-types"></div><div id="tab-bal"></div>`;
  const fv = () => Object.fromEntries([...m.querySelectorAll('#fb [data-f]')].map((e) => [e.dataset.f, e.value]));
  const txLabel = (x) => `${(lk.ships.find((s) => s.id === x.ship_id) || {}).name || ''} · ${x.sailing_no}`;
  const fees = new TablePanel({
    host: '#ft',
    resource: 'fees',
    module: 'fees',
    params: fv,
    export: ['xlsx', 'docx'],
    newRow: () => {
      const f = fv();
      return {
        fee_date: App.today(),
        direction: 'out',
        fee_type_id: f.fee_type_id ? Number(f.fee_type_id) : null,
        ship_id: f.ship_id ? Number(f.ship_id) : null,
      };
    },
    columns: [
      { key: 'fee_date', title: 'Date', type: 'date' },
      { key: 'fee_type_id', title: 'Fee type', type: 'select', options: App.opts(lk.feeTypes), width: 120 },
      { key: 'ship_id', title: 'Ship', type: 'select', options: App.opts(lk.ships), width: 100 },
      {
        key: 'transaction_id',
        title: 'Sailing transaction',
        type: 'select',
        width: 150,
        options: (r) =>
          lk.transactions.filter((x) => !r || !r.ship_id || x.ship_id === Number(r.ship_id)).map((x) => ({ v: x.id, l: txLabel(x) })),
      },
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
      { key: 'cash', title: 'Cash', type: 'number', sum: true, width: 120 },
      { key: 'note', title: 'Note', width: 250 },
    ],
  });
  m.querySelector('#fb').addEventListener('change', () => fees.load(true));
  const types = new TablePanel({
    host: '#tab-types',
    resource: 'fee_types',
    module: 'fees',
    afterSave: () => App.lookups(true),
    columns: [
      { key: 'code', title: 'Code', width: 70 },
      { key: 'name', title: 'Fee type', width: 160 },
      { key: 'opening_balance', title: 'Basic balance', type: 'number', sum: true, width: 130 },
      { key: 'balance_date', title: 'Balance date', type: 'date' },
      { key: 'sort_order', title: 'Order', type: 'int', width: 55 },
      { key: 'note', title: 'Note', width: 220 },
    ],
  });
  const bh = document.createElement('p');
  bh.className = 'muted';
  bh.textContent = 'Basic balance = cash at the balance date. Balance = basic balance + fees in − fees out from that date on.';
  document.getElementById('tab-types').appendChild(bh);
  async function balance() {
    const d = await App.api('/api/dashboard');
    const b = d.balances || [];
    const tot = (k) => b.reduce((s, x) => s + Number(x[k]), 0);
    document.getElementById(
      'tab-bal',
    ).innerHTML = `<div class="fee-balances card"><table class="simple"><tr><th>Fee type</th><th class="num">Basic balance</th><th class="num">In</th><th class="num">Out</th><th class="num">Balance</th></tr>
      ${b
        .map(
          (x) =>
            `<tr><td>${E(x.name)}</td><td class="num">${F(x.opening_balance)}</td><td class="num">${F(x.cash_in)}</td><td class="num">${F(
              x.cash_out,
            )}</td><td class="num"><b>${F(x.balance)}</b></td></tr>`,
        )
        .join('')}
      <tr><th>Total</th><th class="num">${F(tot('opening_balance'))}</th><th class="num">${F(tot('cash_in'))}</th><th class="num">${F(
      tot('cash_out'),
    )}</th><th class="num">${F(tot('balance'))}</th></tr></table></div>`;
  }
  const panels = { fees, types };
  const loaded = new Set();
  App.tabs(m.querySelector('#tabs'), (n) => {
    Grid.active = panels[n] || null;
    if (panels[n] && !loaded.has(n)) {
      loaded.add(n);
      panels[n].load();
    }
    if (n === 'bal') balance().catch(App.fail);
  });
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
