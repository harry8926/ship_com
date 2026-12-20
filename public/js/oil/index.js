import { App } from '../core/app.js';
import { Util } from '../core/util.js';
import { TablePanel } from '../grid/table-panel.js';
import { createOilDialogs } from './dialogs.js';
import { setupActions } from './menu.js';

// Oil consumption log per ship: ROB, received, consumed, running hours, distance.
async function start() {
  await App.init('oil');
  const lk = await App.lookups();
  const E = App.esc;
  const m = document.getElementById('main');
  m.innerHTML = `<h1>Oil consumption</h1><div class="card bar" id="fb">
    <label>Ship <select data-f="ship_id"><option value="">all</option>${lk.ships
      .map((s) => `<option value="${s.id}">${E(s.name)}</option>`)
      .join('')}</select></label>
    <label>Sailing transaction <select data-f="transaction_id"><option value="">all</option></select></label>
    <label>Oil type <input data-f="oil_type" size="10"></label>
    <label>From <input type="date" data-f="from"></label><label>To <input type="date" data-f="to"></label></div><div id="t"></div>
    <p class="muted">ROB = remaining on board. ROB end = ROB start + received − consumed (calculated automatically). A new row takes the ROB end of the previous row as ROB start.</p>`;
  const fb = m.querySelector('#fb');
  const txSel = fb.querySelector('[data-f=transaction_id]');
  const txLabel = (x) => `${(lk.ships.find((s) => s.id === x.ship_id) || {}).name || ''} · ${x.sailing_no}`;
  const fillTx = () => {
    const s = Number(fb.querySelector('[data-f=ship_id]').value);
    txSel.innerHTML =
      '<option value="">all</option>' +
      lk.transactions
        .filter((x) => !s || x.ship_id === s)
        .map((x) => `<option value="${x.id}">${E(txLabel(x))}</option>`)
        .join('');
  };
  fillTx();
  const fv = () => Object.fromEntries([...fb.querySelectorAll('[data-f]')].map((e) => [e.dataset.f, e.value]));
  const { numberOrZero, roundTo } = Util;
  const canEdit = App.can('oil', true);
  const robInputs = ['rob_start', 'received', 'consumed'];
  const remaining = (row) => roundTo(numberOrZero(row.rob_start) + numberOrZero(row.received) - numberOrZero(row.consumed), 3);
  const p = new TablePanel({
    host: '#t',
    resource: 'oil_consumption',
    module: 'oil',
    params: fv,
    export: ['xlsx', 'docx'],
    columns: [
      { key: 'ship_id', title: 'Ship', type: 'select', options: App.opts(lk.ships), width: 100 },
      {
        key: 'transaction_id',
        title: 'Sailing no.',
        type: 'select',
        width: 130,
        options: (r) =>
          lk.transactions.filter((x) => !r || !r.ship_id || x.ship_id === Number(r.ship_id)).map((x) => ({ v: x.id, l: txLabel(x) })),
      },
      { key: 'log_date', title: 'Date', type: 'date' },
      { key: 'oil_type', title: 'Oil type', width: 90 },
      { key: 'rob_start', title: 'ROB start (t)', type: 'number', decimals: 3, width: 95 },
      { key: 'received', title: 'Received (t)', type: 'number', decimals: 3, sum: true, width: 95 },
      { key: 'consumed', title: 'Consumed (t)', type: 'number', decimals: 3, sum: true, width: 95 },
      { key: 'rob_end', title: 'ROB end (t)', type: 'number', decimals: 3, width: 95 },
      { key: 'running_hours', title: 'Running hours', type: 'number', sum: true, width: 90 },
      { key: 'distance_nm', title: 'Distance (nm)', type: 'number', sum: true, width: 90 },
      { key: 'note', title: 'Note', width: 180 },
      ...(canEdit
        ? [
            {
              key: '_more',
              title: 'More',
              type: 'readonly',
              width: 64,
              render: () =>
                '<button class="oil-more" aria-label="More" title="More" aria-controls="oil-actions" aria-expanded="false">•••</button>',
            },
          ]
        : []),
    ],
    newRow: () => {
      const f = fv(),
        rows = p.grid.rows;
      const ship = f.ship_id ? Number(f.ship_id) : rows[rows.length - 1]?.ship_id ?? null;
      const prev = [...rows].reverse().find((r) => r.ship_id === ship) || {};
      return {
        ship_id: ship,
        transaction_id: f.transaction_id ? Number(f.transaction_id) : prev.transaction_id ?? null,
        log_date: App.today(),
        oil_type: prev.oil_type || 'Diesel',
        rob_start: prev.rob_end ?? null,
      };
    },
    onChange: (row, key) => {
      if (row && robInputs.includes(key)) p.grid.setValue(row, 'rob_end', remaining(row));
    },
  });
  if (canEdit) setupActions(p.grid, createOilDialogs({ p, robInputs, remaining, lk }));

  fb.addEventListener('change', (e) => {
    if (e.target.dataset.f === 'ship_id') fillTx();
    p.load(true);
  });
  p.load();
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
