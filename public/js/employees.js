// Employees: spreadsheet editing, profile dialog with photo, search, xlsx/docx export.
/* global App, TablePanel */
(async () => {
  await App.init('employees');
  const lk = await App.lookups();
  const m = document.getElementById('main');
  m.innerHTML = `<h1>Employees</h1>
    <div class="card bar" id="search">
      <label>Name <input data-f="name" size="12"></label><label>Department <select data-f="department_id"><option value="">all</option>${lk.departments.map((d) => `<option value="${d.id}">${App.esc(d.name)}</option>`).join('')}</select></label>
      <label>Region <input data-f="region" size="10"></label><label>Address <input data-f="address" size="12"></label>
      <label>Job role <input data-f="job_role" size="10"></label><label>Phone <input data-f="phone" size="10"></label>
      <label>Ship <select data-f="ship_id"><option value="">all</option>${lk.ships.map((s) => `<option value="${s.id}">${App.esc(s.name)}</option>`).join('')}</select></label>
      <label>Gender <select data-f="gender"><option value="">all</option><option>M</option><option>F</option></select></label>
      <label>Visible <select data-f="visible"><option value="">all</option><option value="1">yes</option><option value="0">no</option></select></label>
      <label>Any <input data-f="q" size="10" placeholder="any text"></label>
      <button class="pri" id="go">${App.icon('search')}Search</button><button id="clr">${App.icon('x')}Clear</button></div>
    <div id="tbl"></div><p class="muted">Double-click a row (or press F2) to open the profile and upload a photo. Tab / Enter moves to the next cell.</p>`;
  const sv = () => Object.fromEntries([...m.querySelectorAll('[data-f]')].map((e) => [e.dataset.f, e.value]));
  const profileBtn = Object.assign(document.createElement('button'), { innerHTML: `${App.icon('user')}Profile`, onclick: () => { const r = p.grid.selected(); if (r) profile(r); else App.toast('Select a row first'); } });
  const cols = [
    { key: 'photo', title: 'Photo', type: 'image', width: 40 },
    { key: 'name', title: 'Name', width: 140 }, { key: 'birthday', title: 'Birthday', type: 'date' },
    { key: 'gender', title: 'Gender', type: 'select', options: [{ v: 'M', l: 'M' }, { v: 'F', l: 'F' }], width: 55 },
    { key: 'department_id', title: 'Department', type: 'select', options: App.opts(lk.departments), width: 130 }, { key: 'home_phone', title: 'Home phone', width: 110 }, { key: 'mobile', title: 'Smart phone', width: 110 },
    { key: 'address', title: 'Address', width: 200 }, { key: 'region', title: 'Region', width: 100 }, { key: 'prev_job', title: 'Previous job', width: 130 },
    { key: 'job_role', title: 'Job role', width: 110 }, { key: 'role_id', title: 'Marine role', type: 'select', options: App.opts(lk.roles), width: 120 },
    { key: 'ship_id', title: 'Ship', type: 'select', options: App.opts(lk.ships), width: 100 },
    { key: 'nationality', title: 'Nationality', width: 90 }, { key: 'birthplace', title: 'Place of birth', width: 110 },
    { key: 'passport_no', title: 'Passport no.', width: 100 }, { key: 'seaman_book_no', title: "Seaman's book no.", width: 110 },
    { key: 'visible', title: 'Visible', type: 'check', width: 50 }, { key: 'note', title: 'Note', width: 150 },
  ];
  const p = new TablePanel({
    host: '#tbl', resource: 'employees', module: 'employees', columns: cols, export: ['xlsx', 'docx'], extra: profileBtn,
    params: sv, newRow: () => ({ visible: 1 }), onDblClick: (r) => profile(r),
    exportTitle: () => (Object.values(sv()).some(Boolean) ? 'Employees – search result' : 'Employees'),
    rowClass: (r) => (Number(r.visible) ? '' : 'muted'),
  });
  m.querySelector('#go').onclick = () => p.load(true);
  m.querySelector('#clr').onclick = () => { m.querySelectorAll('[data-f]').forEach((e) => (e.value = '')); p.load(true); };
  m.querySelector('#search').addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') p.load(true); });
  m.querySelector('#search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); p.load(true); } });
  p.load();

  function profile(row) {
    const ro = !p.canEdit;
    const f = document.createElement('div');
    const field = (c) => {
      const v = row[c.key];
      if (c.type === 'select') return `<select data-k="${c.key}" ${ro ? 'disabled' : ''}><option value=""></option>${c.options.map((o) => `<option value="${o.v}"${String(o.v) === String(v) ? ' selected' : ''}>${App.esc(o.l)}</option>`).join('')}</select>`;
      if (c.type === 'check') return `<input type="checkbox" data-k="${c.key}" ${Number(v) ? 'checked' : ''} ${ro ? 'disabled' : ''} style="justify-self:start">`;
      return `<input data-k="${c.key}" type="${c.type === 'date' ? 'date' : 'text'}" value="${App.esc(v ?? '')}" ${ro ? 'readonly' : ''}>`;
    };
    const fc = cols.filter((c) => c.type !== 'image');
    f.innerHTML = `<div class="photo-box"><div style="text-align:center"><img id="pimg" src="${row.photo ? '/uploads/' + App.esc(row.photo) : ''}" alt="no photo">
      ${ro ? '' : `<br><label class="btn" style="margin-top:8px">${App.icon('camera')}Upload photo<input type="file" id="pfile" accept="image/*" hidden></label>
      ${row.photo ? `<br><button id="pdel" class="danger" style="margin-top:6px">${App.icon('trash')}Remove photo</button>` : ''}`}</div>
      <div class="form" style="flex:1">${fc.map((c) => `<label>${c.title}</label>${field(c)}`).join('')}</div></div>`;
    const apply = () => {
      f.querySelectorAll('[data-k]').forEach((e) => {
        const c = cols.find((x) => x.key === e.dataset.k);
        let v = e.type === 'checkbox' ? (e.checked ? 1 : 0) : e.value;
        if (c.type === 'select' && v !== '' && typeof c.options[0]?.v === 'number') v = Number(v);
        if (v === '' && c.type !== undefined) v = null;
        if (String(v ?? '') !== String(row[c.key] ?? '')) p.grid.setValue(row, c.key, v);
      });
    };
    const d = App.dialog({ title: `Profile – ${row.name || 'new employee'}`, body: f, width: '980px',
      buttons: ro ? [{ label: 'Close' }] : [{ label: 'Cancel' }, { label: 'Apply', onClick: apply }, { label: 'Save', cls: 'pri', onClick: async () => { apply(); return p.save(); } }] });
    const fileIn = f.querySelector('#pfile');
    if (fileIn) fileIn.onchange = async () => {
      if (!row.id) { App.toast('Save the new employee first, then upload the photo', 'err'); fileIn.value = ''; return; }
      const fd = new FormData(); fd.append('photo', fileIn.files[0]);
      try {
        const r = await App.api(`/api/photo/employees/${row.id}`, { method: 'POST', body: fd });
        row.photo = r.photo; f.querySelector('#pimg').src = '/uploads/' + r.photo; p.grid.updateCell(row, 'photo'); App.toast('Photo uploaded', 'ok');
      } catch (e) { App.fail(e); }
    };
    const del = f.querySelector('#pdel');
    if (del) del.onclick = async () => {
      if (!(await App.confirm('Remove the photo?'))) return;
      await App.api(`/api/photo/employees/${row.id}`, { method: 'DELETE' }).catch(App.fail);
      row.photo = null; f.querySelector('#pimg').removeAttribute('src'); p.grid.updateCell(row, 'photo'); del.remove();
    };
    return d;
  }
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
