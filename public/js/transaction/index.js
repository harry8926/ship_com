import { App } from '../core/app.js';
import { Grid } from '../grid/grid.js';
import { createBudget } from './budget.js';
import { createCrew } from './crew.js';
import { createItems } from './items.js';
import { createPortDocuments } from './port-documents.js';
import { setupPrint } from './print.js';
import { createProfit } from './profit.js';
import { createTrack } from './track.js';

const E = App.esc;

// One sailing transaction: goods & cash, crew & salary, budget, profit, port-entry documents, track.
async function start() {
  await App.init('sailing');
  const id = Number(new URLSearchParams(location.search).get('id'));
  const m = document.getElementById('main');
  if (!id) {
    m.innerHTML = '<div class="card">No transaction selected. <a href="/sailing.html">Go to sailing</a></div>';
    return;
  }
  const [lk, t] = await Promise.all([App.lookups(), App.api('/api/sailing/' + id)]);
  m.innerHTML = `<div class="bar"><a href="/sailing.html?ship=${t.ship_id}&year=${t.year}">← Sailing</a>
    <h1 class="transaction-title">${E(t.ship_name)} · Sailing no. ${E(t.sailing_no)}</h1>
    <span class="muted">${t.year} · ${t.status} · ${App.fd(t.begin_date) || '?'} – ${App.fd(t.end_date) || '?'} · ${E(
    t.origin || '',
  )} → ${E(t.destination || '')} ${t.cargo ? '· ' + E(t.cargo) : ''}</span>
    <span class="sp"></span><button id="print-transaction" class="iconbtn" title="Print (Ctrl+P)" aria-label="Print" aria-keyshortcuts="Control+P Meta+P">${App.icon(
      'printer',
    )}</button></div>
    <div class="tabs" id="tabs"><button data-tab="items">Goods &amp; cash</button><button data-tab="crew">Crew &amp; salary</button>
      <button data-tab="budget">Budget</button><button data-tab="profit">Profit</button><button data-tab="port">Port-entry documents</button><button data-tab="track">Track</button></div>
    <div id="transaction-metadata" class="card transaction-metadata" role="group" aria-label="Transaction metadata"></div>
    <div id="tab-items"></div><div id="tab-crew"></div><div id="tab-budget"></div><div id="tab-profit"></div><div id="tab-port"></div><div id="tab-track"></div>`;
  const parent = () => id;
  const sel = (list, label) => App.opts(list, label);

  // All three grids share the same transaction header.
  const header = m.querySelector('#transaction-metadata');
  const keys = Array.from({ length: 8 }, (_, i) => 'metadata' + (i + 1));
  const canEdit = App.can('sailing', true);
  header.innerHTML = keys
    .map((key) => `<label>${key}<input type="text" name="${key}" maxlength="500" ${canEdit ? '' : 'readonly'}></label>`)
    .join('');
  const fields = [...header.querySelectorAll('input')];
  fields.forEach((field) => {
    field.value = t[field.name] ?? '';
  });
  const changed = (field) => field.value !== (t[field.name] ?? '');
  const metadata = {
    isDirty: () => fields.some(changed),
    changes: () => Object.fromEntries(fields.filter(changed).map((field) => [field.name, field.value])),
    saved: (values) => Object.assign(t, values),
  };

  const shared = { parent, metadata, t, sel, lk };
  const panels = {
    items: createItems(shared),
    crew: createCrew({ ...shared, id }),
    budget: createBudget(shared),
  };
  const printButton = setupPrint({ m, t, fields, panels });
  const profit = createProfit({ id });
  const portTab = createPortDocuments({ id, t });
  const track = createTrack({ id, t });
  const loaded = new Set();
  App.tabs(m.querySelector('#tabs'), (name) => {
    Grid.active = panels[name] || null;
    header.classList.toggle('hidden', !panels[name]);
    printButton.classList.toggle('hidden', !panels[name]);
    if (panels[name] && !loaded.has(name)) {
      loaded.add(name);
      panels[name].load();
    }
    if (name === 'profit') profit().catch(App.fail);
    if (name === 'track') track().catch(App.fail);
    if (name === 'port') portTab().catch(App.fail);
  });
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
