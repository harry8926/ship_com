// Sailing: choose a ship (or all ships) and a year, edit the transactions (identified by sailing number);
// normal salary by marine role.
/* global App, Constants, TablePanel, Grid, Charts, L */
(async () => {
  const { FLEET_PAGE_SIZES, FLEET_DEFAULT_PAGE_SIZE } = Constants;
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

  m.innerHTML = `
    <h1>Sailing</h1>
    <div class="tabs" id="tabs">
      <button data-tab="tx">Transactions</button>
      <button data-tab="state">Ship state</button>
      <button data-tab="sal">Normal salary by marine role</button>
    </div>

    <div class="bar card" id="shipbar">
      <label><b>Ship</b> <select id="ship"></select></label>
      <fieldset id="yearbox" aria-label="Transaction year" disabled>
        <label for="year">Year</label>
        <button type="button" class="iconbtn" id="previous-year" aria-label="Previous year" title="Previous year">${App.icon('minus')}</button>
        <select id="year"></select>
        <button type="button" class="iconbtn" id="next-year" aria-label="Next year" title="Next year">${App.icon('plus')}</button>
      </fieldset>
    </div>

    <div id="tab-state" class="hidden">
      <div class="card" id="sstate"></div>
      <div class="fleet-card card">
        <div class="card-h">
          <h2>Current position of all ships</h2>
          <span class="sp"></span>
          <label class="muted"><input type="checkbox" id="ftracks" checked> Tracks of current transactions</label>
          <button id="ffit" class="iconbtn" title="Show all ships">${App.icon('map')}</button>
        </div>
        <div id="smap" class="sailing-map"></div>
        <div id="flist" class="sailing-fleet">
          <table class="g">
            <thead><tr><th>Ship</th><th>State</th><th>Position</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <nav class="bar" aria-label="Ship state table pagination">
          <label>Rows per page
            <select id="fleet-page-size">
              ${FLEET_PAGE_SIZES.map((size) => `<option value="${size}"${size === FLEET_DEFAULT_PAGE_SIZE ? ' selected' : ''}>${size}</option>`).join('')}
              <option value="custom">Custom</option>
            </select>
          </label>
          <form id="fleet-custom-size" class="hidden">
            <input id="fleet-custom-rows" aria-label="Custom rows per page" type="number" min="1" max="${Number.MAX_SAFE_INTEGER}" step="1" value="${FLEET_DEFAULT_PAGE_SIZE}" required>
            <button type="submit">Apply</button>
          </form>
          <span class="sp"></span>
          <span id="fleet-range" class="muted" role="status"></span>
          <button type="button" id="fleet-prev" disabled>Previous</button>
          <button type="button" id="fleet-next" disabled>Next</button>
        </nav>
      </div>
    </div>

    <div id="tab-tx">
      <div id="tbl"></div>
      <p class="muted">
        Double-click a transaction (or use “Open”) to edit its goods, cash, crew, salary, budget and profit.
        Choose the ship of a transaction in the “Ship” column.
      </p>
      <div class="sailing-profit card">
        <div class="card-h">
          <h2 id="pctitle">Profit by sailing transaction</h2>
          <span class="sp"></span>
          <span class="muted">income − expense − salary − fees · click a column to open it</span>
        </div>
        <div id="pchart"></div>
        <div id="psum" class="muted"></div>
      </div>
    </div>

    <div id="tab-sal" class="hidden">
      <div id="sal"></div>
      <p class="muted">The monthly salary is used when a marine is added to a sailing (daily salary = monthly / 30).</p>
    </div>`;

  // ------------------------------------------------------------ ship combo and year
  const shipEl = m.querySelector('#ship');
  const yearBox = m.querySelector('#yearbox');
  const yearEl = m.querySelector('#year');
  const previousYear = m.querySelector('#previous-year');
  const nextYear = m.querySelector('#next-year');
  let latest = [];
  let tracks = [];

  // the option text carries the ship's last reported state, e.g. "Ship 1 · Sailing"
  function fillShips() {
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

  // ------------------------------------------------------------ ship state
  let smap = null;
  let slay = null;
  const fleetPageSize = m.querySelector('#fleet-page-size');
  const fleetCustomSize = m.querySelector('#fleet-custom-size');
  const fleetCustomRows = m.querySelector('#fleet-custom-rows');
  const fleetRows = m.querySelector('#flist tbody');
  const fleetRange = m.querySelector('#fleet-range');
  const fleetPrev = m.querySelector('#fleet-prev');
  const fleetNext = m.querySelector('#fleet-next');
  let rowsPerPage = Number(fleetPageSize.value);
  let fleetPage = 0;

  async function loadStates() {
    try {
      [latest, tracks] = await Promise.all([App.api('/api/ships/latest'), App.api('/api/ships/tracks')]);
    } catch {
      latest = [];
      tracks = [];
    }
    fillShips();
    showState();
  }

  function showState() {
    const card = m.querySelector('#sstate');
    card.classList.toggle('hidden', !ship);
    if (!ship) {
      showFleet(false);
      return;
    }
    const s = latest.find((x) => x.ship_id === ship) || {};
    const t = tracks.find((x) => x.ship_id === ship);
    const cell = (label, value) =>
      `<div><div class="muted">${label}</div><div class="ship-state-value">${value}</div></div>`;

    card.innerHTML = `
      <div class="card-h">
        <span class="ship-state-icon ic">${App.icon('ship')}</span>
        <div><h2>${E(shipName(ship))}</h2><span class="muted">State of the ship</span></div>
        <span class="sp"></span>
        ${
          s.state
            ? `<span class="ship-state-badge badge ${s.state}">${App.STATES[s.state][0]}</span>`
            : '<span class="badge">No report yet</span>'
        }
        ${App.can('ships') ? '<a href="/ships.html" class="ship-states-link">Ship states →</a>' : ''}
      </div>
      <div class="ship-state-fields">
        ${cell('Reported', s.state_time ? E(App.fdt(s.state_time)) : '–')}
        ${cell('Port / target', E(s.port || '–'))}
        ${cell('Position', s.lat != null ? `${s.lat}, ${s.lon}` : '–')}
        ${cell('Speed / course', s.speed_kn != null || s.course != null ? `${s.speed_kn ?? '–'} kn · ${s.course ?? '–'}°` : '–')}
        ${cell(
          'Current transaction',
          t
            ? `<a href="/transaction.html?id=${t.tx.id}">${E(t.tx.sailing_no)}</a> <span class="badge ${t.tx.status}">${t.tx.status}</span>`
            : '–',
        )}
        ${cell('Route', t ? `${E(t.tx.origin || '?')} → ${E(t.tx.destination || '?')}` : '–')}
      </div>
      ${s.note ? `<p class="ship-state-note muted">${E(s.note)}</p>` : ''}`;
    showFleet(false);
  }

  // all ships on one map: last reported position (and the track of the current transaction); click a ship to select it
  let fitted = false;
  let mapP = null;

  function age(t) {
    if (!t) return '';
    const h = (Date.now() - new Date(String(t).replace(' ', 'T')).getTime()) / 3600000;
    if (h < 1) return 'just now';
    return h < 48 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' days ago';
  }

  function showFleetRows() {
    const total = lk.ships.length;
    const lastPage = Math.max(0, Math.ceil(total / rowsPerPage) - 1);
    fleetPage = Math.max(0, Math.min(fleetPage, lastPage));
    const start = fleetPage * rowsPerPage;
    const end = Math.min(start + rowsPerPage, total);
    fleetRows.innerHTML = lk.ships.slice(start, end)
      .map((sh) => {
        const s = latest.find((x) => x.ship_id === sh.id) || {};
        const pos =
          s.lat != null
            ? `${Math.abs(s.lat).toFixed(3)}°${s.lat >= 0 ? 'N' : 'S'} ${Math.abs(s.lon).toFixed(3)}°${s.lon >= 0 ? 'E' : 'W'}`
            : '–';
        return `
          <tr data-id="${sh.id}" class="clickable ${sh.id === ship ? 'sel' : ''}">
            <td><b>${E(sh.name)}</b>${s.port ? `<br><small class="muted">${E(s.port)}</small>` : ''}</td>
            <td>${s.state ? `<span class="badge ${s.state}">${App.STATES[s.state][0]}</span>` : '<span class="muted">–</span>'}</td>
            <td>
              <span class="position-coordinates">${pos}</span>
              ${s.state_time ? `<br><small class="muted" title="${E(App.fdt(s.state_time))}">${age(s.state_time)}</small>` : ''}
            </td>
          </tr>`;
      })
      .join('');
    fleetRange.textContent = total ? `${start + 1}–${end} of ${total} ships` : 'No ships';
    fleetPrev.disabled = fleetPage === 0;
    fleetNext.disabled = fleetPage === lastPage;
  }

  function showFleet(fit) {
    showFleetRows();
    const map = m.querySelector('#smap');
    if (!window.L) {
      map.classList.add('hidden');
      return;
    }
    const draw = () => {
      if (m.querySelector('#tab-state').classList.contains('hidden')) return;
      const pts = App.drawFleet(
        slay,
        { states: latest, tracks },
        {
          showTracks: m.querySelector('#ftracks').checked,
          selected: ship || null,
          onClick: (s) => selectShip(s.ship_id),
        },
      );
      smap.invalidateSize();
      if ((fit || !fitted) && pts.length) {
        smap.fitBounds(pts, { padding: [30, 30], maxZoom: 7 });
        fitted = true;
      }
    };
    if (!mapP) {
      mapP = App.setupMap(map, { scrollWheelZoom: true }).then((mp) => {
        smap = mp;
        slay = L.layerGroup().addTo(mp);
        new ResizeObserver(() => mp.invalidateSize({ debounceMoveend: true })).observe(map);
      });
    }
    mapP.then(draw).catch(() => {});
  }

  function panToShip() {
    const s = latest.find((x) => x.ship_id === ship);
    if (smap && s && s.lat != null) smap.panTo([s.lat, s.lon]);
  }

  m.querySelector('#flist').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (tr) selectShip(Number(tr.dataset.id)).then(panToShip);
  });
  function setRowsPerPage(size) {
    rowsPerPage = size;
    fleetPage = 0;
    showFleetRows();
  }
  fleetPageSize.addEventListener('change', () => {
    const custom = fleetPageSize.value === 'custom';
    fleetCustomSize.classList.toggle('hidden', !custom);
    if (custom) {
      fleetCustomRows.focus();
    } else {
      setRowsPerPage(Number(fleetPageSize.value));
    }
  });
  fleetCustomSize.addEventListener('submit', (e) => {
    e.preventDefault();
    if (fleetCustomRows.reportValidity()) setRowsPerPage(fleetCustomRows.valueAsNumber);
  });
  fleetPrev.addEventListener('click', () => {
    fleetPage -= 1;
    showFleetRows();
  });
  fleetNext.addEventListener('click', () => {
    fleetPage += 1;
    showFleetRows();
  });
  m.querySelector('#ftracks').addEventListener('change', () => showFleet(false));
  m.querySelector('#ffit').addEventListener('click', () => showFleet(true));

  // ------------------------------------------------------------ transactions
  const open = (r) => {
    if (r.id) location.href = `/transaction.html?id=${r.id}`;
    else App.toast('Save the transaction first');
  };
  const openBtn = Object.assign(document.createElement('button'), {
    innerHTML: `${App.icon('folder')}Open`,
    onclick: () => {
      const r = p.grid.selected();
      if (r) open(r);
      else App.toast('Select a transaction');
    },
  });

  // next free sailing number of a ship in the selected year, e.g. 2026-03
  function nextSailingNo(shipId) {
    const n = p.grid.rows.filter((r) => Number(r.ship_id) === shipId).length + 1;
    return `${year}-${String(n).padStart(2, '0')}`;
  }

  const p = new TablePanel({
    host: '#tbl',
    resource: 'transactions',
    module: 'sailing',
    extra: openBtn,
    params: () => ({ ship_id: ship || '', year }),
    exportTitle: () => `Sailing transactions – ${shipLabel()} ${year}`,
    newRow: () => {
      const shipId = ship || lk.ships[0]?.id;
      return { ship_id: shipId, year, status: 'planned', sailing_no: nextSailingNo(shipId) };
    },
    onDblClick: open,
    onLoad: () => profits().catch(() => {}),
    afterSave: () => profits().catch(() => {}),
    columns: [
      { key: 'ship_id', title: 'Ship', type: 'select', width: 120, options: lk.ships.map((s) => ({ v: s.id, l: s.name })) },
      { key: 'sailing_no', title: 'Sailing no.', width: 110 },
      { key: 'year', title: 'Year', type: 'int', width: 60, group: false },
      { key: 'status', title: 'Status', type: 'select', options: ['planned', 'sailing', 'finished'].map((v) => ({ v, l: v })) },
      { key: 'begin_date', title: 'Begin', type: 'date' },
      { key: 'end_date', title: 'End', type: 'date' },
      { key: 'origin', title: 'From', width: 120 },
      { key: 'destination', title: 'To', width: 120 },
      { key: 'cargo', title: 'Cargo', width: 120 },
      { key: 'note', title: 'Note', width: 180 },
      { key: '_open', title: '', type: 'readonly', render: (r) => (r.id ? `<a href="/transaction.html?id=${r.id}">open →</a>` : '') },
    ],
  });

  // ------------------------------------------------------------ profit of each transaction of the selected ship(s) and year
  let prof = [];

  async function profits() {
    prof = await App.api('/api/sailing/profits?' + App.qs({ year, ship_id: ship || '' }));
    drawProfit();
  }

  function drawProfit() {
    const el = m.querySelector('#pchart');
    if (!el || m.querySelector('#tab-tx').classList.contains('hidden')) return;
    const F = App.fmt;
    m.querySelector('#pctitle').textContent = `Profit by sailing transaction · ${shipLabel()} ${year}`;
    if (!prof.length) {
      el.innerHTML = '<p class="muted">No transactions in this year</p>';
      m.querySelector('#psum').textContent = '';
      return;
    }
    const bars = prof.map((t) => ({
      label: ship ? t.sailing_no : `${t.ship} ${t.sailing_no}`,
      value: t.profit,
      href: `/transaction.html?id=${t.id}`,
      tip: `<b>${E(t.ship)} · ${E(t.sailing_no)}</b> · ${E(t.status)}<br>
        ${E(t.begin_date || '')} – ${E(t.end_date || '')}<br>
        ${E(t.origin || '?')} → ${E(t.destination || '?')}<br>
        Income ${F(t.income + t.fee_in)}<br>Expense ${F(t.expense)}<br>Salary ${F(t.salary)}<br>Fees ${F(t.fee_out)}<br>
        <b>Profit ${F(t.profit)}</b>`,
    }));
    Charts.columns(el, bars, { label: 'Profit by sailing transaction', rotate: prof.length > 10 || !ship, height: 260 });
    const total = prof.reduce((a, t) => a + t.profit, 0);
    m.querySelector('#psum').innerHTML =
      `${prof.length} transactions · total profit <b class="${total < 0 ? 'neg' : 'pos'}">${F(total)}</b>`;
  }
  Charts.onResize(drawProfit);

  // ------------------------------------------------------------ selection
  async function reload() {
    localStorage.setItem('sailing.ship', ship);
    localStorage.setItem('sailing.year', year);
    fillShips();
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

  // ------------------------------------------------------------ normal salary table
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
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
