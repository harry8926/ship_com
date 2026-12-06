// Users of the site and their privileges per module (view / edit).
/* global App, Grid */
(async () => {
  await App.init('users');
  const { modules } = await App.api('/api/me');
  const canEdit = App.can('users', true);
  const E = App.esc;
  const m = document.getElementById('main');
  m.innerHTML = `<h1>Users</h1><div class="bar">${canEdit ? `<button id="add" title="Add user (Ctrl+I)">${App.icon('plus')}Add</button><button id="del" class="danger" title="Delete selected user">${App.icon('trash')}Delete</button>
    <button id="save" class="pri" title="Save (Ctrl+S)">${App.icon('save')}Save</button>` : ''}<button id="rl" class="iconbtn" title="Reload">${App.icon('refresh')}</button></div>
    <div class="grid2" style="grid-template-columns:3fr 2fr"><div id="ug"></div><div class="card" id="pv"><p class="muted">Select a user to edit privileges.</p></div></div>
    <p class="muted">Type a password only for new users or to reset a password (at least 6 characters). Admin users have every privilege.</p>`;
  const grid = new Grid(m.querySelector('#ug'), {
    readOnly: !canEdit,
    columns: [{ key: 'username', title: 'User name', width: 120 }, { key: 'full_name', title: 'Full name', width: 150 },
      { key: 'password', title: 'New password', width: 110 }, { key: 'is_admin', title: 'Admin', type: 'check', width: 50 },
      { key: 'active', title: 'Active', type: 'check', width: 50 }, { key: 'note', title: 'Note', width: 150 }],
    newRow: () => ({ active: 1, is_admin: 0, privileges: [{ module: 'dashboard', can_view: 1, can_edit: 0 }] }),
    onSelect: (r) => privs(r),
    onChange: (r) => { if (r) privs(r); },
  });
  // make the password cell a password field
  new MutationObserver(() => m.querySelectorAll('#ug tbody tr').forEach((tr) => { const i = tr.children[3]?.querySelector('input'); if (i) { i.type = 'password'; i.autocomplete = 'new-password'; } }))
    .observe(m.querySelector('#ug'), { childList: true, subtree: true });
  const panel = { host: m.querySelector('#ug'), o: {}, add: () => grid.addRow(), save, exportAs: () => {} };
  grid.panel = panel; Grid.active = panel;

  function privs(r) {
    const pv = m.querySelector('#pv');
    if (!r) { pv.innerHTML = '<p class="muted">Select a user.</p>'; return; }
    r.privileges = r.privileges || [];
    const get = (mod) => r.privileges.find((p) => p.module === mod) || { module: mod, can_view: 0, can_edit: 0 };
    const admin = Number(r.is_admin);
    pv.innerHTML = `<h2 style="margin-top:0">Privileges of ${E(r.username || 'new user')}</h2>${admin ? '<p class="pos">Admin – all privileges.</p>' : ''}
      <table class="simple"><tr><th>Module</th><th>View</th><th>Edit</th></tr>${modules.map(([k, t]) => { const p = get(k); return `<tr><td>${E(t)}</td>
      <td><input type="checkbox" data-m="${k}" data-p="can_view" ${admin || p.can_view || p.can_edit ? 'checked' : ''} ${admin || !canEdit ? 'disabled' : ''}></td>
      <td><input type="checkbox" data-m="${k}" data-p="can_edit" ${admin || p.can_edit ? 'checked' : ''} ${admin || !canEdit ? 'disabled' : ''}></td></tr>`; }).join('')}</table>
      ${canEdit && !admin ? '<div class="bar"><button id="pall">All view</button><button id="pedit">All edit</button><button id="pnone">None</button></div>' : ''}`;
    const set = (mod, key, val) => {
      let p = r.privileges.find((x) => x.module === mod);
      if (!p) { p = { module: mod, can_view: 0, can_edit: 0 }; r.privileges.push(p); }
      p[key] = val ? 1 : 0;
      if (key === 'can_edit' && val) p.can_view = 1;
      if (key === 'can_view' && !val) p.can_edit = 0;
      if (r._st === '') r._st = 'dirty';
      grid.updateRowState(r);
    };
    pv.onchange = (e) => { const c = e.target; if (c.dataset.m) { set(c.dataset.m, c.dataset.p, c.checked); privs(r); } };
    const bulk = (v, ed) => { modules.forEach(([k]) => { set(k, 'can_view', v); set(k, 'can_edit', ed); }); privs(r); };
    pv.querySelector('#pall')?.addEventListener('click', () => bulk(1, 0));
    pv.querySelector('#pedit')?.addEventListener('click', () => bulk(1, 1));
    pv.querySelector('#pnone')?.addEventListener('click', () => bulk(0, 0));
  }
  async function load() { grid.setRows(await App.api('/api/users')); privs(null); }
  async function save() {
    const ch = grid.getChanges();
    if (!ch.rows.length && !ch.deleted.length) { App.toast('Nothing to save'); return; }
    try { await App.api('/api/users', { method: 'PUT', body: ch }); App.toast('Saved', 'ok'); await load(); } catch (e) { App.fail(e); }
  }
  if (canEdit) {
    m.querySelector('#add').onclick = () => grid.addRow();
    m.querySelector('#del').onclick = async () => { if (grid.selected() && (await App.confirm('Delete the selected user? Stored when you click Save.'))) grid.deleteSelected(); };
    m.querySelector('#save').onclick = save;
  }
  m.querySelector('#rl').onclick = async () => { if (!grid.isDirty() || (await App.confirm('Discard changes?'))) load().catch(App.fail); };
  load().catch(App.fail);
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
