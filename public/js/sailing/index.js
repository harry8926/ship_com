import { App } from '../core/app.js';
import { Grid } from '../grid/grid.js';
import { TablePanel } from '../grid/table-panel.js';
import { createFleet } from './fleet.js';
import { renderSailingLayout } from './layout.js';
import { createProfitChart } from './profit.js';
import { createTransactions } from './transactions.js';

// Sailing: choose a ship (or all ships) and a year, edit the transactions (identified by sailing number);
// normal salary by marine role.
async function start() {
  await App.init('sailing');
  const lk = await App.lookups();
  const m = document.getElementById('main');
  const qp = new URLSearchParams(location.search);
  const E = App.esc;

  // ship 0 = all ships
  const storedShip = qp.get('ship') ?? localStorage.getItem('sailing.ship');
  let ship = storedShip === null ? 0 : Number(storedShip) || 0;
  if (ship && !lk.ships.some((s) => s.id === ship)) ship = 0;
  const currentYear = new Date().getFullYear();
  const storedYear = Number(qp.get('year') || localStorage.getItem('sailing.year'));
  let year = Number.isSafeInteger(storedYear) && storedYear > 0 ? storedYear : currentYear;

  const shipName = (id) => (lk.ships.find((s) => s.id === id) || {}).name || '';
  const shipLabel = () => (ship ? shipName(ship) : 'All ships');
  renderSailingLayout(m);
  // ship combo and year
  const shipEl = m.querySelector('#ship');
  const yearBox = m.querySelector('#yearbox');
  const yearEl = m.querySelector('#year');
  const previousYear = m.querySelector('#previous-year');
  const nextYear = m.querySelector('#next-year');

  // the option text carries the ship's last reported state, e.g. "Ship 1 · Sailing"
  function fillShips(latest) {
    const opt = (id, text) => `<option value="${id}"${id === ship ? ' selected' : ''}>${E(text)}</option>`;
    shipEl.innerHTML =
      opt(0, 'All ships') +
      lk.ships
        .map((s) => {
          const st = latest.find((x) => x.ship_id === s.id);
          const state = st && st.state ? ` · ${App.STATES[st.state][0]}` : '';
          return opt(s.id, s.name + state);
        })
        .join('');
  }

  async function years() {
    const saved = await App.api('/api/sailing/years?' + App.qs({ ship_id: ship || '' }));
    const ys = new Set(saved.map(Number));
    ys.add(currentYear);
    ys.add(year);
    yearEl.innerHTML = [...ys]
      .sort((a, b) => b - a)
      .map((y) => `<option${y === year ? ' selected' : ''}>${y}</option>`)
      .join('');
    previousYear.disabled = year <= 1;
  }

  const selection = {
    get ship() {
      return ship;
    },
    get year() {
      return year;
    },
  };
  const { loadStates, showState, panToShip, showFleet, getLatest } = createFleet({
    m,
    lk,
    getShip: () => ship,
    selectShip,
    shipName,
    fillShips,
  });
  const { profits, drawProfit } = createProfitChart({ m, selection, shipLabel });
  const p = createTransactions({ lk, selection, shipLabel, profits });

  // selection
  async function reload() {
    localStorage.setItem('sailing.ship', ship);
    localStorage.setItem('sailing.year', year);
    fillShips(getLatest());
    showState();
    await years();
    await p.load();
  }

  async function selectShip(id) {
    if (id === ship) return;
    if (p.grid.isDirty() && !(await App.confirm('Discard unsaved changes?'))) {
      shipEl.value = ship;
      return;
    }
    ship = id;
    await reload();
  }

  shipEl.onchange = () => selectShip(Number(shipEl.value)).then(panToShip);

  async function selectYear(value) {
    if (yearBox.disabled || value === year) return;
    yearBox.disabled = true;
    try {
      if (p.grid.isDirty() && !(await App.confirm('Discard unsaved changes?'))) {
        yearEl.value = year;
        return;
      }
      year = value;
      await reload();
    } catch (error) {
      App.fail(error);
    } finally {
      yearBox.disabled = false;
    }
  }
  yearEl.onchange = () => selectYear(Number(yearEl.value));
  previousYear.onclick = () => selectYear(year - 1);
  nextYear.onclick = () => selectYear(year + 1);

  loadStates();
  setInterval(() => {
    if (!document.hidden) loadStates();
  }, Constants.SHIP_STATE_REFRESH_MS);

  // normal salary table
  const sal = new TablePanel({
    host: '#sal',
    resource: 'marine_roles',
    module: 'sailing',
    title: 'Normal salary table',
    columns: [
      { key: 'name', title: 'Marine role', width: 180 },
      { key: 'monthly_salary', title: 'Monthly salary', type: 'number', width: 130 },
      { key: 'sort_order', title: 'Order', type: 'int', width: 60 },
      { key: 'note', title: 'Note', width: 220 },
    ],
  });

  App.tabs(m.querySelector('#tabs'), (t) => {
    Grid.active = t === 'sal' ? sal : p;
    m.querySelector('#shipbar').classList.toggle('hidden', t === 'sal');
    yearBox.classList.toggle('hidden', t !== 'tx');
    if (t === 'sal' && !sal.loaded) {
      sal.loaded = true;
      sal.load();
    }
    if (t === 'tx') drawProfit();
    if (t === 'state') showFleet(false);
  });

  await reload();
  yearBox.disabled = false;
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
