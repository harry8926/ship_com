// One sailing transaction: goods & cash, crew & salary, budget, profit, port-entry documents, track.
/* global App, TablePanel, Grid */
(async () => {
  await App.init('sailing');
  const id = Number(new URLSearchParams(location.search).get('id'));
  const m = document.getElementById('main');
  if (!id) { m.innerHTML = '<div class="card">No transaction selected. <a href="/sailing.html">Go to sailing</a></div>'; return; }
  const [lk, t] = await Promise.all([App.lookups(), App.api('/api/sailing/' + id)]);
  const E = App.esc, F = App.fmt;
  const r2 = (x) => Math.round(x * 100) / 100;
  const num = (x) => Number(String(x ?? '').replace(/,/g, '')) || 0;
  m.innerHTML = `<div class="bar"><a href="/sailing.html?ship=${t.ship_id}&year=${t.year}">← Sailing</a>
    <h1 style="margin:0 12px">${E(t.ship_name)} · Sailing no. ${E(t.sailing_no)}</h1>
    <span class="muted">${t.year} · ${t.status} · ${App.fd(t.begin_date) || '?'} – ${App.fd(t.end_date) || '?'} · ${E(t.origin || '')} → ${E(t.destination || '')} ${t.cargo ? '· ' + E(t.cargo) : ''}</span></div>
    <div class="tabs" id="tabs"><button data-tab="items">Goods &amp; cash</button><button data-tab="crew">Crew &amp; salary</button>
      <button data-tab="budget">Budget</button><button data-tab="profit">Profit</button><button data-tab="port">Port-entry documents</button><button data-tab="track">Track</button></div>
    <div id="tab-items"></div><div id="tab-crew"></div><div id="tab-budget"></div><div id="tab-profit"></div><div id="tab-port"></div><div id="tab-track"></div>`;
  const parent = () => id;
  const sel = (list, label) => App.opts(list, label);

  // ---------------- goods & cash
  const items = new TablePanel({
    host: '#tab-items', resource: 'transaction_items', module: 'sailing', parentKey: 'transaction_id', parent,
    exportTitle: () => `Transaction ${t.ship_name} ${t.sailing_no}`,
    columns: [
      { key: 'seq', title: 'No.', type: 'int', width: 45 }, { key: 'good_name', title: 'Name of good', width: 150, suggest: Grid.goods({ name: 'good_name', standard: 'standard', unit: 'unit', price: 'price' }) },
      { key: 'item_date', title: 'Date', type: 'date' }, { key: 'unit', title: 'Unit', width: 55 }, { key: 'standard', title: 'Standard', width: 90 },
      { key: 'quantity', title: 'Quantity', type: 'number', decimals: 3, sum: true, width: 90 }, { key: 'price', title: 'Price', type: 'number', width: 90 },
      { key: 'cash', title: 'Cash', type: 'number', sum: true, width: 110 },
      { key: 'direction', title: 'In/Out', type: 'select', options: [{ v: 'in', l: 'in' }, { v: 'out', l: 'out' }], width: 60 },
      { key: 'settlement_id', title: 'Settlement', type: 'select', options: sel(lk.settlement), width: 110 },
      { key: 'business_id', title: 'Business', type: 'select', options: sel(lk.business), width: 110 },
      { key: 'subject_id', title: 'Subject', type: 'select', options: sel(lk.subject), width: 110 },
      { key: 'note', title: 'Note', width: 140 },
    ],
    newRow: () => {
      const rows = items.grid.rows, last = rows[rows.length - 1] || {};
      return { seq: rows.reduce((a, r) => Math.max(a, Number(r.seq) || 0), 0) + 1, item_date: last.item_date || t.begin_date || App.today(),
        unit: last.unit || 't', direction: last.direction || 'in', settlement_id: last.settlement_id ?? null, business_id: last.business_id ?? null, subject_id: last.subject_id ?? null };
    },
    onChange: (row, key) => {
      if (row && (key === 'quantity' || key === 'price')) items.grid.setValue(row, 'cash', r2(num(row.quantity) * num(row.price)));
      inOut();
    },
    onLoad: () => inOut(),
  });
  const io = document.createElement('div');
  io.className = 'muted'; io.style.margin = '6px 0';
  document.getElementById('tab-items').appendChild(io);
  function inOut() {
    let i = 0, o = 0;
    items.grid.rows.forEach((r) => { if (r.direction === 'out') o += num(r.cash); else if (r.direction === 'in') i += num(r.cash); });
    io.innerHTML = `Cash in: <b class="pos">${F(i)}</b> &nbsp; Cash out: <b class="neg">${F(o)}</b> &nbsp; Net: <b>${F(i - o)}</b> &nbsp;·&nbsp; Quantity × price = cash is calculated automatically. Tab / Enter → next cell; after the last cell a new row is added.`;
  }

  // ---------------- crew & salary
  const roleSalary = (rid) => (lk.roles.find((r) => r.id === Number(rid)) || {}).monthly_salary ?? null;
  const days = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1 : null);
  const addBtn = Object.assign(document.createElement('button'), { innerHTML: `${App.icon('employees')}Select marines…`, onclick: () => pickMarines() });
  const copyBtn = Object.assign(document.createElement('button'), { innerHTML: `${App.icon('copy')}Use older transaction…`, onclick: () => copyCrew() });
  const certBtn = Object.assign(document.createElement('a'), { className: 'btn', innerHTML: `${App.icon('certificates')}Certificates of crew`, href: `/certificates.html?transaction_id=${id}#marine` });
  const crew = new TablePanel({
    host: '#tab-crew', resource: 'transaction_crew', module: 'sailing', parentKey: 'transaction_id', parent, extra: App.can('sailing', true) ? [addBtn, copyBtn, certBtn] : [certBtn],
    exportTitle: () => `Crew salary ${t.ship_name} ${t.sailing_no}`,
    columns: [
      { key: 'employee_id', title: 'Marine', type: 'select', options: sel(lk.employees), width: 150 },
      { key: 'role_id', title: 'Role', type: 'select', options: sel(lk.roles), width: 130 },
      { key: 'begin_date', title: 'Begin', type: 'date' }, { key: 'end_date', title: 'End', type: 'date' },
      { key: 'days', title: 'Days', type: 'int', sum: true, width: 55 }, { key: 'monthly_salary', title: 'Monthly salary', type: 'number', width: 100 },
      { key: 'bonus', title: 'Bonus', type: 'number', sum: true, width: 90 }, { key: 'deduction', title: 'Deduction', type: 'number', sum: true, width: 90 },
      { key: 'amount', title: 'Salary amount', type: 'number', sum: true, width: 110 },
      { key: 'sort_order', title: 'Order', type: 'int', width: 50 }, { key: 'note', title: 'Note', width: 130 },
    ],
    newRow: () => ({ begin_date: t.begin_date, end_date: t.end_date, days: days(t.begin_date, t.end_date) }),
    onChange: (row, key) => {
      if (!row) return;
      const g = crew.grid;
      if (key === 'employee_id') {
        const e = lk.employees.find((x) => x.id === Number(row.employee_id));
        if (e && e.role_id && !row.role_id) { g.setValue(row, 'role_id', e.role_id); key = 'role_id'; }
      }
      if (key === 'role_id') g.setValue(row, 'monthly_salary', roleSalary(row.role_id));
      if (key === 'begin_date' || key === 'end_date') g.setValue(row, 'days', days(row.begin_date, row.end_date));
      if (['employee_id', 'role_id', 'begin_date', 'end_date', 'days', 'monthly_salary', 'bonus', 'deduction'].includes(key)) {
        g.setValue(row, 'amount', r2(num(row.monthly_salary) / 30 * num(row.days) + num(row.bonus) - num(row.deduction)));
      }
    },
  });
  const crewNote = document.createElement('p');
  crewNote.className = 'muted';
  crewNote.textContent = 'Salary amount = monthly salary / 30 × days + bonus − deduction. Days = end date − begin date + 1. Monthly salary comes from the normal salary table of the role.';
  document.getElementById('tab-crew').appendChild(crewNote);

  async function pickMarines() {
    if (crew.grid.isDirty()) { App.toast('Save the crew table first', 'err'); return; }
    const inCrew = new Set(crew.grid.rows.map((r) => r.employee_id));
    const f = document.createElement('div');
    const list = () => {
      const s = f.querySelector('#fs').value, q = f.querySelector('#fq').value.toLowerCase();
      f.querySelector('#lst').innerHTML = lk.employees.filter((e) => Number(e.visible) && !inCrew.has(e.id) && (!s || String(e.ship_id) === s) && (!q || e.name.toLowerCase().includes(q)))
        .map((e) => `<label style="display:block"><input type="checkbox" value="${e.id}"> ${E(e.name)} <span class="muted">${E((lk.roles.find((r) => r.id === e.role_id) || {}).name || (lk.departments.find((d) => d.id === e.department_id) || {}).name || '')}</span></label>`).join('') || '<p class="muted">No marines</p>';
    };
    f.innerHTML = `<div class="bar"><label>Ship <select id="fs"><option value="">all</option>${lk.ships.map((s) => `<option value="${s.id}"${s.id === t.ship_id ? ' selected' : ''}>${E(s.name)}</option>`).join('')}</select></label>
      <input id="fq" placeholder="name"><button id="all">Select all</button></div><div id="lst" style="columns:2;min-height:200px"></div>`;
    f.querySelector('#fs').onchange = list; f.querySelector('#fq').oninput = list;
    f.querySelector('#all').onclick = () => f.querySelectorAll('#lst input').forEach((c) => (c.checked = true));
    list();
    App.dialog({ title: 'Organize crew – select marines', body: f, width: '640px', buttons: [{ label: 'Cancel' }, { label: 'Add to crew', cls: 'pri', onClick: async () => {
      const ids = [...f.querySelectorAll('#lst input:checked')].map((c) => Number(c.value));
      if (!ids.length) return false;
      const r = await App.api(`/api/sailing/${id}/crew/add`, { method: 'POST', body: { employee_ids: ids } });
      App.toast(`${r.added} marine(s) added`, 'ok'); crew.load();
    } }] });
  }
  async function copyCrew() {
    if (crew.grid.isDirty()) { App.toast('Save the crew table first', 'err'); return; }
    const txs = (await App.lookups(true)).transactions.filter((x) => x.id !== id);
    const f = document.createElement('div');
    f.innerHTML = `<p>Copy the crew (marines, roles, salaries) of an older transaction. Dates are taken from this transaction; marines already in the crew are skipped.</p>
      <select id="src" style="width:100%">${txs.map((x) => `<option value="${x.id}"${x.ship_id === t.ship_id ? '' : ''}>${E((lk.ships.find((s) => s.id === x.ship_id) || {}).name)} · ${E(x.sailing_no)} · ${x.begin_date || x.year}</option>`).join('')}</select>`;
    const same = txs.find((x) => x.ship_id === t.ship_id);
    if (same) f.querySelector('#src').value = same.id;
    App.dialog({ title: 'Use crew of an older transaction', body: f, width: '520px', buttons: [{ label: 'Cancel' }, { label: 'Copy crew', cls: 'pri', onClick: async () => {
      const r = await App.api(`/api/sailing/${id}/crew/copy`, { method: 'POST', body: { from_id: f.querySelector('#src').value } });
      App.toast(`${r.added} marine(s) added`, 'ok'); crew.load();
    } }] });
  }

  // ---------------- budget
  const budget = new TablePanel({
    host: '#tab-budget', resource: 'transaction_budget', module: 'sailing', parentKey: 'transaction_id', parent,
    exportTitle: () => `Budget ${t.ship_name} ${t.sailing_no}`,
    columns: [
      { key: 'direction', title: 'Income / expense', type: 'select', options: [{ v: 'in', l: 'income' }, { v: 'out', l: 'expense' }], width: 100 },
      { key: 'subject_id', title: 'Subject', type: 'select', options: sel(lk.subject), width: 130 }, { key: 'item', title: 'Budget item', width: 200 },
      { key: 'planned_amount', title: 'Planned amount', type: 'number', sum: true, width: 130 }, { key: 'note', title: 'Note', width: 200 },
    ],
    newRow: () => ({ direction: 'out' }),
  });

  // ---------------- profit
  const pr = document.getElementById('tab-profit');
  async function profit() {
    const s = await App.api(`/api/sailing/${id}/summary`);
    const c = (x) => (x < 0 ? 'neg' : 'pos');
    const b = s.budget;
    pr.innerHTML = `<div class="bar"><button id="pexp">${App.icon('download')}xlsx</button><button id="pref" class="iconbtn" title="Reload">${App.icon('refresh')}</button></div><div class="grid2">
      <div class="card"><h2 style="margin-top:0">Profit of the transaction</h2><table class="simple">
      <tr><td>Income (goods in)</td><td class="num">${F(s.income)}</td></tr><tr><td>Other income (fees in)</td><td class="num">${F(s.fee_in)}</td></tr>
      <tr><td>Expense (goods out)</td><td class="num neg">−${F(s.expense)}</td></tr><tr><td>Crew salary (${s.crew} marines)</td><td class="num neg">−${F(s.salary)}</td></tr>
      <tr><td>Fees paid</td><td class="num neg">−${F(s.fee_out)}</td></tr>
      <tr><th>Profit</th><th class="num ${c(s.profit)}" style="font-size:18px">${F(s.profit)}</th></tr>
      <tr><td class="muted">Budget profit</td><td class="num muted">${F(b.planned_profit)}</td></tr></table>
      <p class="muted">Fees are linked to this transaction on the Fees page.</p></div>
      <div class="card"><h2 style="margin-top:0">Budget vs. actual</h2><table class="simple"><tr><th></th><th>Item / subject</th><th class="num">Planned</th><th class="num">Actual</th><th class="num">Variance</th></tr>
      ${b.rows.map((x) => `<tr><td>${x.direction === 'in' ? 'income' : 'expense'}</td><td>${E(x.item || x.subject || '')}${x.item && x.subject ? ` <span class="muted">(${E(x.subject)})</span>` : ''}</td>
      <td class="num">${F(x.planned_amount)}</td><td class="num">${x.actual === null ? '' : F(x.actual)}</td><td class="num ${x.variance === null ? '' : c(x.variance)}">${x.variance === null ? '' : F(x.variance)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No budget lines</td></tr>'}
      <tr><th colspan="2">Planned income / expense</th><th class="num">${F(b.planned_in)} / ${F(b.planned_out)}</th><th></th><th></th></tr></table>
      <p class="muted">Actual = goods &amp; cash rows with the same subject and direction.</p></div></div>`;
    pr.querySelector('#pexp').onclick = () => App.download(`/api/sailing/${id}/summary/export`);
    pr.querySelector('#pref').onclick = () => profit().catch(App.fail);
  }

  // ---------------- port-entry documents (China / Russia), see src/portdocs.js and docs/port-entry-examples
  const po = document.getElementById('tab-port');
  const PORT_KEY = `portdocs.${id}`;
  const PORT_FIELDS = [
    // [name, label, type, countries ('' = both)]
    ['direction', 'Arrival / departure', 'direction', ''],
    ['port', 'Port of arrival', 'text', ''],
    ['eta', 'Arrival (ETA)', 'datetime-local', ''],
    ['etd', 'Departure (ETD)', 'datetime-local', ''],
    ['last_port', 'Last port of call', 'text', ''],
    ['via', 'Ports passed', 'text', ''],
    ['next_port', 'Next port of call', 'text', ''],
    ['berth', 'Berth / anchorage', 'text', ''],
    ['agent', "Ship's agent (name, phone)", 'text', ''],
    ['master', 'Master', 'text', ''],
    ['passengers', 'Passengers', 'number', ''],
    ['cargo', 'Cargo description', 'text', ''],
    ['registry_no', 'Registry certificate no.', 'text', ''],
    ['registry_date', 'Registry certificate date', 'date', ''],
    ['name_cn', 'Ship name in Chinese', 'text', 'cn'],
    ['draft_fore', 'Arrival draft fore (m)', 'number', 'cn'],
    ['draft_aft', 'Arrival draft aft (m)', 'number', 'cn'],
    ['draft_out', 'Max. departure draft (m)', 'number', 'cn'],
    ['air_draft', 'Max. height above water (m)', 'number', 'cn'],
    ['dangerous', 'Cargo is dangerous goods', 'checkbox', 'cn'],
    ['remarks', 'Remarks', 'text', ''],
    ['sign_date', 'Date of signing', 'date', ''],
  ];
  const DOC_HINT = {
    entry: () => 'MSA form',
    gd: () => 'ship, voyage, attached documents',
    cargo: (i) => `${i.cargo.length} cargo line(s) from goods “in”`,
    stores: (i) => `${i.stores} item(s) in stock on board`,
    effects: (i) => `${i.crew} crew`,
    crew: (i) => `${i.crew} crew`,
  };
  let portInfo = null;

  async function portTab() {
    if (portInfo) return;
    po.innerHTML = '<p class="muted">Loading…</p>';
    portInfo = await App.api(`/api/sailing/${id}/port-docs/info`);
    drawPort();
  }

  function portDefaults(i) {
    const saved = JSON.parse(localStorage.getItem(PORT_KEY) || 'null');
    if (saved) return saved;
    return {
      country: 'cn',
      direction: 'arrival',
      port: t.destination || '',
      eta: t.end_date ? `${t.end_date}T08:00` : '',
      etd: '',
      last_port: t.origin || '',
      agent: localStorage.getItem('portdocs.agent') || '',
      master: i.master || '',
      passengers: 0,
      cargo: t.cargo || i.cargo.map((c) => c.name).join(', '),
      dangerous: i.dangerous,
      reference: false,
    };
  }

  function drawPort() {
    const i = portInfo;
    const v = portDefaults(i);
    v.sign_date = App.today();
    const field = ([name, label, type, only]) => {
      const val = v[name] ?? '';
      let input;
      if (type === 'direction') {
        input = `<select name="direction"><option value="arrival">Arrival / 抵港 / Приход</option>
          <option value="departure"${val === 'departure' ? ' selected' : ''}>Departure / 离港 / Отход</option></select>`;
      } else if (type === 'checkbox') {
        input = `<input type="checkbox" name="${name}"${val ? ' checked' : ''} style="justify-self:start">`;
      } else {
        const fromSpec = { name_cn: i.spec.NAME_CN, air_draft: i.spec.AIR_DRAFT }[name];
        const ph = fromSpec !== undefined && fromSpec !== '' ? ` placeholder="${E(`${fromSpec} (from the specification)`)}"` : '';
        input = `<input type="${type}" name="${name}" value="${E(val)}"${type === 'number' ? ' step="any" min="0"' : ''}${ph}>`;
      }
      return `<label data-only="${only}">${E(label)}</label><span data-only="${only}" style="display:contents">${input}</span>`;
    };
    po.innerHTML = `<div class="grid2" style="grid-template-columns:minmax(0,3fr) minmax(0,2fr);align-items:start">
      <div class="card">
        <div class="card-h"><h2>Port-entry documents</h2></div>
        <div class="tabs" id="pcountry" style="margin-bottom:10px">
          <button data-c="cn">China 中国</button><button data-c="ru">Russia Россия</button>
        </div>
        <form id="pform" class="form" style="grid-template-columns:190px 1fr" onsubmit="return false">
          ${PORT_FIELDS.map(field).join('')}
        </form>
      </div>
      <div>
        <div class="card">
          <h2 style="margin-top:0">Documents</h2>
          <div id="pdocs"></div>
          <div style="margin-top:10px">Format
            <label style="margin-left:10px"><input type="radio" name="pfmt" value="docx"${v.format === 'xlsx' ? '' : ' checked'}> Word (.docx)</label>
            <label style="margin-left:10px"><input type="radio" name="pfmt" value="xlsx"${v.format === 'xlsx' ? ' checked' : ''}> Excel (.xlsx)</label>
          </div>
          <label style="display:block;margin-top:10px">
            <input type="checkbox" id="pref"${v.reference ? ' checked' : ''}> Add blank reference forms from <code>docs</code> (<span id="prefn"></span>)
          </label>
          <details style="margin:4px 0 0 22px"><summary class="muted">Files</summary><ul id="preflist" class="muted" style="margin:4px 0"></ul></details>
          <p style="margin-top:14px"><button class="pri" id="pmake">${App.icon('download')}Make documents</button></p>
          <p class="muted">Word: one .docx per document (several come as a .zip). Excel: one .xlsx with a sheet per document.
            Reference forms are added to a .zip. Labels are bilingual
            (Chinese + English or Russian + English) and follow the IMO FAL forms and the examples in <code>docs/port-entry-examples</code>.</p>
        </div>
        <div class="card" id="pwarn"${i.warnings.length ? '' : ' hidden'}>
          <h2 style="margin-top:0">Check before sending</h2>
          <ul style="margin:0;padding-left:18px">${i.warnings.map((w) => `<li>${E(w)}</li>`).join('')}</ul>
          <p class="muted">Crew data comes from the <a href="/employees.html">Employees</a> page, ship data from <a href="/certificates.html#spec">Certificates → Ship technical specification</a>,
            cargo from “Goods &amp; cash” (direction in) and stores from the stock on board (<a href="/materials.html">Materials</a>).</p>
        </div>
      </div>
    </div>`;

    const form = po.querySelector('#pform');
    // ticked documents per country; the saved choice is used for the saved country
    const chosen = { cn: null, ru: null };
    if (v.docs && chosen[v.country] === null) chosen[v.country] = new Set(v.docs);
    let country = v.country;

    const setCountry = (c) => {
      country = c;
      po.querySelectorAll('#pcountry button').forEach((b) => b.classList.toggle('on', b.dataset.c === c));
      form.querySelectorAll('[data-only]').forEach((el) => {
        const show = el.dataset.only === '' || el.dataset.only === c;
        el.style.display = show ? (el.tagName === 'SPAN' ? 'contents' : '') : 'none';
      });
      if (!chosen[c]) chosen[c] = new Set(i.docs[c].map((d) => d.key));
      po.querySelector('#pdocs').innerHTML = i.docs[c].map((d) => `<label style="display:block;margin:3px 0">
        <input type="checkbox" value="${d.key}"${chosen[c].has(d.key) ? ' checked' : ''}>
        <b>${E(d.title)}</b> ${E(d.en)}${d.fal ? ` <span class="muted">(FAL ${d.fal})</span>` : ''}
        <span class="muted">· ${E(DOC_HINT[d.key](i))}</span></label>`).join('');
      po.querySelectorAll('#pdocs input').forEach((cb) => {
        cb.onchange = () => (cb.checked ? chosen[c].add(cb.value) : chosen[c].delete(cb.value));
      });
      const refs = i.reference[c];
      po.querySelector('#prefn').textContent = `${refs.length} file${refs.length === 1 ? '' : 's'}`;
      po.querySelector('#preflist').innerHTML = refs.map((f) => `<li>${E(f)}</li>`).join('') || '<li>docs/port-entry-examples was not found</li>';
    };
    po.querySelectorAll('#pcountry button').forEach((b) => { b.onclick = () => setCountry(b.dataset.c); });
    setCountry(country);

    const collect = () => {
      const o = { country };
      PORT_FIELDS.forEach(([name, , type]) => {
        const el = form.elements[name];
        o[name] = type === 'checkbox' ? el.checked : el.value.trim();
      });
      o.docs = [...po.querySelectorAll('#pdocs input:checked')].map((c) => c.value);
      o.reference = po.querySelector('#pref').checked;
      o.format = po.querySelector('[name=pfmt]:checked').value;
      return o;
    };

    po.querySelector('#pmake').onclick = () => {
      const o = collect();
      if (!o.docs.length && !o.reference) { App.toast('Select at least one document', 'err'); return; }
      const { sign_date: _s, ...keep } = o;
      localStorage.setItem(PORT_KEY, JSON.stringify(keep));
      if (o.agent) localStorage.setItem('portdocs.agent', o.agent);
      App.download(`/api/sailing/${id}/port-docs?` + App.qs({
        ...o,
        docs: o.docs.join(','),
        dangerous: o.dangerous ? 1 : '',
        reference: o.reference ? 1 : '',
      }));
    };
  }

  // ---------------- track of this transaction on the map
  const tk = document.getElementById('tab-track');
  let tmap = null;
  async function track() {
    if (!window.L) { tk.innerHTML = '<p class="muted">Map library not loaded.</p>'; return; }
    const [tr] = await App.api('/api/ships/tracks?transaction_id=' + id);
    const pts = tr ? tr.points : [];
    if (!tmap) {
      tk.innerHTML = `<div class="grid2" style="grid-template-columns:2fr 1fr"><div id="tmap" class="map" style="height:520px"></div>
        <div class="card" style="max-height:520px;overflow:auto"><div class="card-h"><h2>Reports</h2><span class="sp"></span><span class="muted">${pts.length}</span></div><div id="tlist"></div></div></div>
        <p class="muted">Positions come from Ship states between the begin and end date of this transaction. Add reports on the Ship states page.</p>`;
      tmap = await App.setupMap(tk.querySelector('#tmap'));
      tmap._lay = L.layerGroup().addTo(tmap);
    }
    tmap.invalidateSize();
    const last = pts[pts.length - 1];
    const drawn = App.drawFleet(tmap._lay, { tracks: tr ? [tr] : [], states: last ? [{ ship_id: t.ship_id, ship: t.ship_name, ...last }] : [] });
    if (drawn.length) tmap.fitBounds(drawn, { padding: [40, 40], maxZoom: 9 });
    tk.querySelector('#tlist').innerHTML = pts.slice().reverse().map((p) => `<div class="tx-item"><span class="ic">${App.icon('nav')}</span><div><b>${E(App.fdt(p.state_time))}</b>
      <small>${E((App.STATES[p.state] || [''])[0])}${p.port ? ' · ' + E(p.port) : ''}</small><small>${p.lat}, ${p.lon}${p.speed_kn != null ? ' · ' + p.speed_kn + ' kn' : ''}</small></div></div>`).join('')
      || '<p class="muted">No positions reported during this transaction yet.</p>';
  }

  const panels = { items, crew, budget };
  const loaded = new Set();
  App.tabs(m.querySelector('#tabs'), (name) => {
    Grid.active = panels[name] || null;
    if (panels[name] && !loaded.has(name)) { loaded.add(name); panels[name].load(); }
    if (name === 'profit') profit().catch(App.fail);
    if (name === 'track') track().catch(App.fail);
    if (name === 'port') portTab().catch(App.fail);
  });
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
