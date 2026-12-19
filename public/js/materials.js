// Materials: buy, move between stores, out, consume (store → ship), stock, stores.
/* global App, Util, TablePanel, Grid, Charts, mountMaterialWallet, Constants */
(async () => {
  const { MATERIAL_KINDS: KINDS } = Constants;
  await App.init('materials');
  const currencies = await App.api('/api/materials/currencies');
  let lk = await App.lookups();
  const currencyOptions = (codes) => codes.map((code) => ({ v: code, l: code === 'CNY' ? 'CNY (RMB)' : code }));
  const E = App.esc, F = App.fmt;
  const tableNumber = (value, maxDecimals = 2) => F(value, 0, { maxDecimals });
  const m = document.getElementById('main');
  const { from: first, to: lastDay } = Util.monthRange();
  m.innerHTML = `<h1>Materials</h1><div class="tabs" id="tabs">${Object.entries(KINDS).map(([k, v]) => `<button data-tab="${k}">${v.title}</button>`).join('')}
    <button data-tab="analysis">Analysis</button><button data-tab="stock">Stock</button><button data-tab="stores">Stores</button>
    <button data-tab="rates">Daily currency</button><button data-tab="wallet">Wallet</button></div>
    <div class="card bar" id="fb"><label>From <input type="date" data-f="from" value="${first}"></label><label>To <input type="date" data-f="to" value="${lastDay}"></label>
      <label>Material <input data-f="material" size="12"></label><label>Store / ship <select data-f="loc_id" class="locsel"></select></label></div>
    ${[...Object.keys(KINDS), 'analysis', 'stock', 'stores', 'rates', 'wallet'].map((k) => `<div id="tab-${k}"></div>`).join('')}`;
  const fb = m.querySelector('#fb');
  const locOpts = () => lk.locations.map((l) => ({ v: l.id, l: (l.kind === 'ship' ? 'Ship · ' : 'Store · ') + l.name }));
  const locationOptions = () => '<option value="">All</option>' + locOpts().map((o) => `<option value="${o.v}">${E(o.l)}</option>`).join('');
  const fillLoc = () => m.querySelectorAll('.locsel').forEach((s) => { const v = s.value; s.innerHTML = locationOptions(); s.value = v; });
  fillLoc();
  const fv = () => Object.fromEntries([...fb.querySelectorAll('[data-f]')].map((e) => [e.dataset.f, e.value]));
  const { numberOrZero, roundTo } = Util;
  const stockRows = (loc_id) => App.api('/api/materials/stock?' + App.qs({ loc_id }));

  const panels = {};
  const addFromStock = Object.assign(document.createElement('button'), {
    type: 'button',
    innerHTML: `${App.icon('plus')}Add from stock`,
    onclick: () => pickStock(panels.out.grid),
  });
  const canEdit = App.can('materials', true);
  for (const [kind, K] of Object.entries(KINDS)) {
    const host = document.getElementById('tab-' + kind);
    const ships = () => locOpts().filter((o) => lk.locations.find((l) => l.id === o.v).kind === 'ship');
    const stores = () => locOpts().filter((o) => lk.locations.find((l) => l.id === o.v).kind === 'store');
    const catalog = Grid.goods({ name: 'material', standard: 'standard', unit: 'unit', price: 'price' });
    const suggest = { ...catalog, pick: (good, row) => {
      const values = catalog.pick(good);
      if (row.currency && row.currency !== 'USD') delete values.price;
      return values;
    } };
    const cols = [
      { key: 'move_date', title: 'Date', type: 'date' }, { key: 'material', title: 'Material name', width: 160, suggest }, { key: 'standard', title: 'Standard', width: 100 },
      { key: 'unit', title: 'Unit', width: 55 }, { key: 'quantity', title: 'Quantity', type: 'number', decimals: 3, trimZeros: true, sum: true, width: 90 },
      { key: 'price', title: 'Price', type: 'number', trimZeros: true, width: 90 }, { key: 'cash', title: 'Cash', type: 'number', trimZeros: true, sum: kind === 'consume', width: 110 },
    ];
    if (kind !== 'consume') cols.push(
      { key: 'currency', title: 'Currency', type: 'select', options: currencyOptions(currencies), width: 95 },
      { key: 'exchange_rate', title: 'Saved USD rate', type: 'number', decimals: 8, trimZeros: true, readOnly: true, width: 110 },
    );
    if (K.seller) cols.push({ key: 'seller', title: K.seller, width: 130 });
    if (K.from) cols.push({ key: 'from_loc_id', title: K.from, type: 'select', options: () => (kind === 'consume' ? stores() : locOpts()), width: 130 });
    if (K.to) cols.push({ key: 'to_loc_id', title: K.to, type: 'select', options: () => (kind === 'consume' ? ships() : locOpts()), width: 130 });
    if (kind === 'buy' || kind === 'out') cols.push({ key: 'wallet_id', title: 'Wallet', type: 'readonly', width: 100,
      render: (row) => row.wallet_id ? `Posted #${E(row.wallet_id)}` : '–' });
    cols.push({ key: 'note', title: 'Note', width: 180 });
    panels[kind] = new TablePanel({
      host, resource: 'material_moves', module: 'materials', canEdit,
      parentKey: 'kind', parent: () => kind, params: fv, columns: cols,
      extra: kind === 'out' && canEdit ? addFromStock : null,
      exportTitle: () => `Materials – ${K.title}`,
      newRow: () => {
        const rows = panels[kind].grid.rows, last = rows[rows.length - 1] || {};
        const def = stores()[0]?.v ?? null;
        return { move_date: last.move_date || App.today(), unit: last.unit || null, seller: last.seller || null, currency: last.currency || 'USD',
          from_loc_id: K.from ? last.from_loc_id ?? def : null, to_loc_id: K.to ? last.to_loc_id ?? (kind === 'move' || kind === 'consume' ? null : def) : null };
      },
      onChange: (row, key) => {
        if (row && (key === 'quantity' || key === 'price')) {
          panels[kind].grid.setValue(row, 'cash', roundTo(numberOrZero(row.quantity) * numberOrZero(row.price), 2));
        }
      },
    });
    const h = document.createElement('p'); h.className = 'muted'; h.textContent = K.help + ' Quantity × price = cash.'; host.appendChild(h);
  }

  function pickStock(grid) {
    const body = document.createElement('div');
    body.innerHTML = `
      <form class="bar">
        <label>Goods name <input type="search" name="material" size="18" autofocus></label>
        <label>Store / ship <select name="location">${locationOptions()}</select></label>
        <button type="submit" class="pri">${App.icon('search')}Search</button>
      </form>
      <p class="muted" role="status"><span data-stock-status></span> · <span data-stock-selection></span></p>
      <div class="table-scroll">
        <table class="simple" hidden>
          <thead><tr><th>Select</th><th>Goods name</th><th>Standard</th><th>Store / ship</th><th class="num">Remaining</th><th>Unit</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>`;
    const form = body.querySelector('form');
    const name = form.elements.material;
    const location = form.elements.location;
    const searchButton = form.querySelector('button');
    const status = body.querySelector('[data-stock-status]');
    const selectionCount = body.querySelector('[data-stock-selection]');
    const table = body.querySelector('table');
    const tbody = table.tBodies[0];
    const filters = fv();
    name.value = filters.material;
    location.value = filters.loc_id;
    const selected = new Map();
    const stockKey = (row) => JSON.stringify([row.loc_id, row.material, row.standard, row.unit]);
    const dialog = App.dialog({ title: 'Add from remaining stock', body, width: '760px', buttons: [
      { label: 'Cancel' },
      { label: 'Confirm', cls: 'pri', onClick: () => {
        if (!selected.size) return false;
        const firstNewRow = grid.rows.length;
        for (const stock of selected.values()) {
          const row = grid.addRow(false);
          grid.setValue(row, 'material', stock.material);
          grid.setValue(row, 'standard', stock.standard);
          grid.setValue(row, 'unit', stock.unit);
          grid.setValue(row, 'from_loc_id', stock.loc_id);
        }
        requestAnimationFrame(() => grid.focusCell(firstNewRow, grid.columns.findIndex((column) => column.key === 'quantity')));
      } },
    ] });
    const confirmButton = dialog.el.querySelector('.df .pri');
    const updateSelection = () => {
      selectionCount.textContent = `${selected.size} selected`;
      confirmButton.disabled = selected.size === 0;
    };
    let matches = [];

    async function search() {
      if (searchButton.disabled) return;
      const query = name.value.trim().toLowerCase();
      searchButton.disabled = true;
      table.hidden = true;
      status.textContent = 'Loading stock…';
      try {
        const rows = await stockRows(location.value);
        matches = rows.filter((row) => row.quantity > 0 && String(row.material ?? '').toLowerCase().includes(query));
        tbody.innerHTML = matches.map((row, i) => `<tr>
          <td><input type="checkbox" data-stock-index="${i}" aria-label="Select ${E(row.material)} from ${E(row.location)}"${selected.has(stockKey(row)) ? ' checked' : ''}></td>
          <td>${E(row.material)}</td><td>${E(row.standard)}</td><td>${E(row.location)}</td>
          <td class="num">${tableNumber(row.quantity, 3)}</td><td>${E(row.unit)}</td></tr>`).join('');
        table.hidden = matches.length === 0;
        status.textContent = matches.length ? `${matches.length} matching stock items` : 'No remaining stock matches your search.';
      } catch (error) {
        status.textContent = error.message || 'Could not load stock.';
      } finally {
        searchButton.disabled = false;
      }
    }

    form.onsubmit = (event) => {
      event.preventDefault();
      search();
    };
    tbody.onchange = (event) => {
      const checkbox = event.target;
      if (!checkbox.matches('input[data-stock-index]') || table.hidden) return;
      const stock = matches[Number(checkbox.dataset.stockIndex)];
      const key = stockKey(stock);
      if (checkbox.checked) selected.set(key, stock);
      else selected.delete(key);
      updateSelection();
    };
    updateSelection();
    search();
  }

  // stock
  const st = document.getElementById('tab-stock');
  st.innerHTML = `<div class="bar"><button id="sx">${App.icon('download')}xlsx</button><button id="sr" class="iconbtn" title="Reload">${App.icon('refresh')}</button></div><div id="sl"></div>`;
  async function stock() {
    const loc = fv().loc_id;
    const rows = await stockRows(loc);
    let cur = null;
    st.querySelector('#sl').innerHTML = `<div class="card"><table class="simple"><tr><th>Store / ship</th><th>Material</th><th>Standard</th><th>Unit</th><th class="num">Remaining quantity</th></tr>
      ${rows.map((r) => { const first = r.location !== cur; cur = r.location; return `<tr><td>${first ? `<b class="material-location">${App.icon(r.kind === 'ship' ? 'ship' : 'store')}${E(r.location)}</b>` : ''}</td><td>${E(r.material || '')}</td>
      <td>${E(r.standard || '')}</td><td>${E(r.unit || '')}</td><td class="num ${r.quantity < 0 ? 'neg' : ''}">${tableNumber(r.quantity, 3)}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">No stock</td></tr>'}</table>
      <p class="muted">Stock = bought + moved in − moved out − out − consumed. Negative stock means a missing purchase or move.</p></div>`;
  }
  st.querySelector('#sx').onclick = () => App.download('/api/materials/stock?' + App.qs({ loc_id: fv().loc_id, fmt: 'xlsx' }));
  st.querySelector('#sr').onclick = () => stock().catch(App.fail);

  // analysis: previous remain, in, out and current remain per material between two dates
  const an = document.getElementById('tab-analysis');
  an.innerHTML = `<div class="card bar"><label>Start date <input type="date" id="af" value="${first}"></label><label>End date <input type="date" id="at" value="${lastDay}"></label>
    <label>Store / ship <select id="al" class="locsel"></select></label><label>Material <input id="aq" size="12" placeholder="filter"></label>
    <button class="pri" id="ago">${App.icon('chart')} Analyse</button><span class="sp"></span><button id="ax">${App.icon('download')} xlsx</button></div>
    <div id="ares"></div>
    <p class="muted">Cash values are in USD. Previous remain = stock before the start date. In = bought (and moved in, when one store or ship is selected). Out = out + consumed (and moved away, when one store or ship is selected).
    Current remain = previous remain + in − out, at the end date. Grouped by material, standard and unit.
    Movements without a cash amount (moves, out, consume) are valued at the average purchase price of the material. Empty cell = 0.</p>`;
  fillLoc();
  const aq = () => ({ from: an.querySelector('#af').value, to: an.querySelector('#at').value, loc_id: an.querySelector('#al').value });
  const blank = (v, d) => (Number(v) ? tableNumber(v, d) : '');
  const fmtX = (k) => {
    // days as yyyy.m.d, months as yyyy.m
    const [y, mo, da] = k.split('-').map(Number);
    return da ? `${y}.${mo}.${da}` : `${y}.${mo}`;
  };
  let last = null;
  function drawCharts() {
    if (!last) return;
    const d = last;
    const tc = an.querySelector('#topc'), lc = an.querySelector('#shipc');
    if (tc) Charts.hbars(tc, d.top.map((t) => ({
      label: `${t.material || '–'}${t.standard ? ' · ' + t.standard : ''}`, value: d.topBy === 'cash' ? t.cash : t.qty,
      display: d.topBy === 'cash' ? F(t.cash) : `${F(t.qty, 3)} ${t.unit || ''}`,
      tip: `<b>${E(t.material || '')}</b>${t.standard ? ' · ' + E(t.standard) : ''}<br>Consumed ${E(F(t.qty, 3))} ${E(t.unit || '')}<br>Cash ${E(F(t.cash))}`,
    })), { labelWidth: 170, valueWidth: 120, color: '--s2' });
    if (lc) Charts.line(lc, { labels: d.byShip.buckets, series: d.byShip.series.map((x) => ({ name: x.ship, slot: x.slot, values: x.values })) },
      { label: 'Consumption cash by ship', fmtX, empty: 'No consumption to ships in this period', height: 260 });
  }
  Charts.onResize(drawCharts);
  async function analysis() {
    const d = last = await App.api('/api/materials/analysis?' + App.qs(aq()));
    const f = an.querySelector('#aq').value.trim().toLowerCase();
    const list = d.rows.filter((r) => !f || String(r.material || '').toLowerCase().includes(f));
    const tot = (k) => list.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const pair = (r, k) => `<td><div class="ro num">${blank(r[k + '_qty'], 3)}</div></td><td><div class="ro num">${blank(r[k + '_cash'])}</div></td>`;
    const card = (ic, c, l, v, sub) => `<div class="kpi-card"><span class="ic ${c}">${App.icon(ic)}</span><div><div class="lbl">${l}</div><div class="val">${v}</div><div class="sub">${sub}</div></div></div>`;
    an.querySelector('#ares').innerHTML = `<div class="material-kpis kpis">
        ${card('materials', 'c1', 'Previous remain', F(tot('prev_cash')), `${list.length} materials`)}
        ${card('download', 'c2', 'In', F(tot('in_cash')), `${list.filter((r) => r.in_qty).length} materials came in`)}
        ${card('upload', 'c3', 'Out', F(tot('out_cash')), `${list.filter((r) => r.out_qty).length} materials went out`)}
        ${card('store', 'c5', 'Current remain', F(tot('remain_cash')), `at ${E(d.to)}`)}</div>
      <div class="material-charts dash">
        <div class="card"><div class="card-h"><h2>Top 10 consumed materials</h2><span class="sp"></span><span class="muted">by ${d.topBy === 'cash' ? 'cash' : 'quantity'}</span></div><div id="topc"></div></div>
        <div class="card"><div class="card-h"><h2>Consumption cash by ship</h2><span class="sp"></span><span class="muted">per ${d.byShip.unit}</span></div><div id="shipc"></div>
          ${d.byShip.series.length ? `<details class="chart-details"><summary class="clickable muted">Show as table</summary><div class="table-scroll"><table class="simple"><tr><th>${d.byShip.unit === 'day' ? 'Day' : 'Month'}</th>${d.byShip.series.map((x) => `<th class="num">${E(x.ship)}</th>`).join('')}</tr>
          ${d.byShip.buckets.map((b, i) => `<tr><td>${E(fmtX(b))}</td>${d.byShip.series.map((x) => `<td class="num">${blank(x.values[i])}</td>`).join('')}</tr>`).join('')}</table></div></details>` : ''}</div></div>
      <div class="gwrap"><table class="g an"><thead>
        <tr><th rowspan="2">Material</th><th rowspan="2">Standard</th><th rowspan="2">Unit</th>
          <th colspan="2" class="grp">Previous remain</th><th colspan="2" class="grp">In</th><th colspan="2" class="grp">Out</th><th colspan="2" class="grp">Current remain</th></tr>
        <tr class="sub">${'<th class="num">Quantity</th><th class="num">Cash</th>'.repeat(4)}</tr></thead><tbody>
      ${list.map((r) => `<tr><td><div class="ro"><b>${E(r.material || '–')}</b></div></td><td><div class="ro">${E(r.standard || '')}</div></td><td><div class="ro">${E(r.unit || '')}</div></td>
        ${pair(r, 'prev')}${pair(r, 'in')}${pair(r, 'out')}
        <td><div class="ro num ${r.remain_qty < 0 ? 'neg' : ''}"><b>${blank(r.remain_qty, 3)}</b></div></td><td><div class="ro num ${r.remain_cash < 0 ? 'neg' : ''}"><b>${blank(r.remain_cash)}</b></div></td></tr>`).join('')
        || '<tr><td colspan="11"><div class="ro muted">No movements</div></td></tr>'}
      </tbody><tfoot><tr><td colspan="3">${list.length} materials · cash totals</td>
        <td></td><td class="num">${blank(tot('prev_cash'))}</td><td></td><td class="num">${blank(tot('in_cash'))}</td>
        <td></td><td class="num">${blank(tot('out_cash'))}</td><td></td><td class="num">${blank(tot('remain_cash'))}</td></tr></tfoot></table></div>`;
    drawCharts();
  }
  an.querySelector('#ago').onclick = () => analysis().catch(App.fail);
  an.querySelector('#aq').oninput = () => analysis().catch(App.fail);
  an.querySelector('#ax').onclick = () => App.download('/api/materials/analysis?' + App.qs({ ...aq(), fmt: 'xlsx' }));

  const stores = new TablePanel({
    host: '#tab-stores', resource: 'locations', module: 'materials', title: 'Stores (ships are added automatically)',
    afterSave: async () => { lk = await App.lookups(true); fillLoc(); },
    columns: [{ key: 'name', title: 'Store', width: 200 }, { key: 'note', title: 'Note', width: 300 }],
  });
  panels.stores = stores;
  const rateHost = m.querySelector('#tab-rates');
  rateHost.innerHTML = '<p class="muted">Enter the number of USD per unit of foreign currency. Each saved movement keeps the rate for its date.</p>';
  panels.rates = new TablePanel({
    host: rateHost, resource: 'material_exchange_rates', module: 'materials',
    newRow: () => ({ rate_date: App.today() }),
    columns: [
      { key: 'rate_date', title: 'Date', type: 'date' },
      { key: 'currency', title: 'Currency', type: 'select', options: currencyOptions(currencies.filter((code) => code !== 'USD')) },
      { key: 'usd_rate', title: 'USD per currency unit', type: 'number', decimals: 8, trimZeros: true },
    ],
  });

  let cur = null;
  let wallet;
  const loaded = new Set();
  fb.addEventListener('change', () => { if (panels[cur] && cur !== 'stores') panels[cur].load(true); else if (cur === 'stock') stock().catch(App.fail); loaded.clear(); loaded.add(cur); });
  App.tabs(m.querySelector('#tabs'), (n) => {
    cur = n;
    fb.classList.toggle('hidden', ['stores', 'analysis', 'rates', 'wallet'].includes(n));
    Grid.active = panels[n] || null;
    if (n === 'stock') stock().catch(App.fail);
    else if (n === 'analysis') analysis().catch(App.fail);
    else if (n === 'wallet') {
      wallet ||= mountMaterialWallet(m.querySelector('#tab-wallet'), {
        from: first, to: lastDay, canEdit,
        movementRow(direction, id) {
          const grid = panels[direction === 'in' ? 'out' : 'buy'].grid;
          return { grid, row: grid.rows.find((row) => row.id === id) };
        },
      });
      wallet.refresh().catch(App.fail);
    }
    else if (!loaded.has(n)) { loaded.add(n); panels[n].load(); }
  });
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
