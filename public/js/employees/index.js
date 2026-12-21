import { App } from '../core/app.js';
import { PagedTablePanel } from '../grid/paged-table-panel.js';
import { profile } from './profile.js';

// Employees: spreadsheet editing, profile dialog with photo, search, xlsx/docx export.
async function start() {
  await App.init('employees');
  const lk = await App.lookups();
  const m = document.getElementById('main');
  m.innerHTML = `<h1>Employees</h1>
    <div class="card bar" id="search">
      <label>Name <input data-f="name" size="12"></label><label>Department <select data-f="department_id"><option value="">all</option>${lk.departments
        .map((d) => `<option value="${d.id}">${App.esc(d.name)}</option>`)
        .join('')}</select></label>
      <label>Region <input data-f="region" size="10"></label><label>Address <input data-f="address" size="12"></label>
      <label>Job role <input data-f="job_role" size="10"></label><label>Phone <input data-f="phone" size="10"></label>
      <label>Ship <select data-f="ship_id"><option value="">all</option>${lk.ships
        .map((s) => `<option value="${s.id}">${App.esc(s.name)}</option>`)
        .join('')}</select></label>
      <label>Gender <select data-f="gender"><option value="">all</option><option>M</option><option>F</option></select></label>
      <label>Visible <select data-f="visible"><option value="">all</option><option value="1">yes</option><option value="0">no</option></select></label>
      <label>Any <input data-f="q" size="10" placeholder="any text"></label>
      <button class="pri" id="go">${App.icon('search')}Search</button><button id="clr">${App.icon('x')}Clear</button></div>
    <div id="tbl"></div><p class="muted">Double-click a row (or press F2) to open the profile and upload a photo. Tab / Enter moves to the next cell.</p>`;
  const sv = () => Object.fromEntries([...m.querySelectorAll('[data-f]')].map((e) => [e.dataset.f, e.value]));
  const profileBtn = Object.assign(document.createElement('button'), {
    innerHTML: `${App.icon('user')}Profile`,
    onclick: () => {
      const r = p.grid.selected();
      if (r) profile(r, p, cols);
      else App.toast('Select a row first');
    },
  });
  const cols = [
    { key: 'photo', title: 'Photo', type: 'image', width: 40 },
    { key: 'name', title: 'Name', width: 140 },
    { key: 'birthday', title: 'Birthday', type: 'date' },
    {
      key: 'gender',
      title: 'Gender',
      type: 'select',
      options: [
        { v: 'M', l: 'M' },
        { v: 'F', l: 'F' },
      ],
      width: 55,
    },
    { key: 'department_id', title: 'Department', type: 'select', options: App.opts(lk.departments), width: 130 },
    { key: 'home_phone', title: 'Home phone', width: 110 },
    { key: 'mobile', title: 'Smart phone', width: 110 },
    { key: 'address', title: 'Address', width: 200 },
    { key: 'region', title: 'Region', width: 100 },
    { key: 'prev_job', title: 'Previous job', width: 130 },
    { key: 'job_role', title: 'Job role', width: 110 },
    { key: 'role_id', title: 'Marine role', type: 'select', options: App.opts(lk.roles), width: 120 },
    { key: 'ship_id', title: 'Ship', type: 'select', options: App.opts(lk.ships), width: 100 },
    { key: 'nationality', title: 'Nationality', width: 90 },
    { key: 'birthplace', title: 'Place of birth', width: 110 },
    { key: 'passport_no', title: 'Passport no.', width: 100 },
    { key: 'seaman_book_no', title: "Seaman's book no.", width: 110 },
    { key: 'visible', title: 'Visible', type: 'check', width: 50 },
    { key: 'note', title: 'Note', width: 150 },
  ];
  const p = new PagedTablePanel(m, {
    paginationLabel: 'Employee list',
    rowLabel: 'employees',
    host: '#tbl',
    resource: 'employees',
    module: 'employees',
    columns: cols,
    export: ['xlsx', 'docx'],
    extra: profileBtn,
    newRow: () => ({ visible: 1 }),
    onDblClick: (r) => profile(r, p, cols),
    exportTitle: () => (Object.values(p.filters).some(Boolean) ? 'Employees – search result' : 'Employees'),
    rowClass: (r) => (Number(r.visible) ? '' : 'muted'),
  });
  const search = () => p.load(true, 1, sv());
  m.querySelector('#go').onclick = search;
  m.querySelector('#clr').onclick = () => p.load(true, 1, {});
  m.querySelector('#search').addEventListener('change', (e) => {
    if (e.target.tagName === 'SELECT') search();
  });
  m.querySelector('#search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      search();
    }
  });
  p.load();
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
