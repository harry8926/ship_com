// Users of the site: their photo and their privileges per module (view / edit).
/* global App, Grid */
(async () => {
  await App.init('users');
  const { modules, user: me } = await App.api('/api/me');
  const canEdit = App.can('users', true);
  const E = App.esc;
  const m = document.getElementById('main');

  m.innerHTML = `
    <h1>Users</h1>
    <div class="bar">
      ${
        canEdit
          ? `<button id="add" title="Add user (Ctrl+I)">${App.icon('plus')}Add</button>
             <button id="del" class="danger" title="Delete selected user">${App.icon('trash')}Delete</button>
             <button id="save" class="pri" title="Save (Ctrl+S)">${App.icon('save')}Save</button>`
          : ''
      }
      <button id="rl" class="iconbtn" title="Reload">${App.icon('refresh')}</button>
    </div>
    <div class="grid2" style="grid-template-columns: 3fr 2fr">
      <div id="ug"></div>
      <div class="card" id="pv"><p class="muted">Select a user to edit the photo and privileges.</p></div>
    </div>
    <p class="muted">
      Type a password only for new users or to reset a password (at least 6 characters).
      Admin users have every privilege. Save a new user before uploading the photo.
    </p>`;

  const columns = [
    { key: 'photo', title: 'Photo', type: 'image', width: 40 },
    { key: 'username', title: 'User name', width: 120 },
    { key: 'full_name', title: 'Full name', width: 150 },
    { key: 'password', title: 'New password', width: 110 },
    { key: 'is_admin', title: 'Admin', type: 'check', width: 50 },
    { key: 'active', title: 'Active', type: 'check', width: 50 },
    { key: 'note', title: 'Note', width: 150 },
  ];

  const grid = new Grid(m.querySelector('#ug'), {
    readOnly: !canEdit,
    columns,
    newRow: () => ({
      active: 1,
      is_admin: 0,
      privileges: [{ module: 'dashboard', can_view: 1, can_edit: 0 }],
    }),
    onSelect: (r) => details(r),
    onChange: (r) => {
      if (r) details(r);
    },
  });

  // make the password cell a password field (+1 for the row-number column)
  const pwCol = 1 + columns.findIndex((c) => c.key === 'password');
  new MutationObserver(() => {
    m.querySelectorAll('#ug tbody tr').forEach((tr) => {
      const input = tr.children[pwCol]?.querySelector('input');
      if (input) {
        input.type = 'password';
        input.autocomplete = 'new-password';
      }
    });
  }).observe(m.querySelector('#ug'), { childList: true, subtree: true });

  const panel = { host: m.querySelector('#ug'), o: {}, add: () => grid.addRow(), save, exportAs: () => {} };
  grid.panel = panel;
  Grid.active = panel;

  // ------------------------------------------------------------ photo of the selected user
  function photoHtml(r) {
    const initial = E((r.full_name || r.username || '?').trim()[0]?.toUpperCase() || '?');
    const img = r.photo ? `<img src="/uploads/${E(r.photo)}" alt="photo">` : `<span class="ph">${initial}</span>`;
    if (!canEdit) return `<div class="user-photo">${img}</div>`;
    return `
      <div class="user-photo">
        ${img}
        <div class="acts">
          <label class="btn">
            ${App.icon('camera')}${r.photo ? 'Change photo' : 'Upload photo'}
            <input type="file" id="pfile" accept="image/*" hidden>
          </label>
          ${r.photo ? `<button id="pdel" class="danger">${App.icon('trash')}Remove photo</button>` : ''}
          <small class="muted">JPEG, PNG, GIF, WebP or BMP · max 15 MB</small>
        </div>
      </div>`;
  }

  // the header shows the logged-in user's photo: keep it in step
  function refreshOwnAvatar(r) {
    if (r.id !== me.id) return;
    const av = document.querySelector('.foot .me .avatar');
    if (!av) return;
    av.innerHTML = r.photo
      ? `<img src="/uploads/${E(r.photo)}" alt="">`
      : E((r.full_name || r.username || '?').trim()[0].toUpperCase());
  }

  function bindPhoto(pv, r) {
    const fileIn = pv.querySelector('#pfile');
    fileIn?.addEventListener('change', async () => {
      const file = fileIn.files[0];
      if (!file) return;
      if (!r.id) {
        App.toast('Save the new user first, then upload the photo', 'err');
        fileIn.value = '';
        return;
      }
      const fd = new FormData();
      fd.append('photo', file);
      try {
        const res = await App.api(`/api/photo/users/${r.id}`, { method: 'POST', body: fd });
        r.photo = res.photo;
        grid.updateCell(r, 'photo');
        refreshOwnAvatar(r);
        details(r);
        App.toast('Photo uploaded', 'ok');
      } catch (e) {
        App.fail(e);
      }
    });

    pv.querySelector('#pdel')?.addEventListener('click', async () => {
      if (!(await App.confirm('Remove the photo?'))) return;
      try {
        await App.api(`/api/photo/users/${r.id}`, { method: 'DELETE' });
        r.photo = null;
        grid.updateCell(r, 'photo');
        refreshOwnAvatar(r);
        details(r);
      } catch (e) {
        App.fail(e);
      }
    });
  }

  // ------------------------------------------------------------ photo + privileges of the selected user
  function details(r) {
    const pv = m.querySelector('#pv');
    if (!r) {
      pv.innerHTML = '<p class="muted">Select a user.</p>';
      return;
    }
    r.privileges = r.privileges || [];
    const get = (mod) => r.privileges.find((p) => p.module === mod) || { module: mod, can_view: 0, can_edit: 0 };
    const admin = Number(r.is_admin);
    const lock = admin || !canEdit ? 'disabled' : '';

    const rows = modules
      .map(([k, title]) => {
        const p = get(k);
        return `
          <tr>
            <td>${E(title)}</td>
            <td><input type="checkbox" data-m="${k}" data-p="can_view" ${admin || p.can_view || p.can_edit ? 'checked' : ''} ${lock}></td>
            <td><input type="checkbox" data-m="${k}" data-p="can_edit" ${admin || p.can_edit ? 'checked' : ''} ${lock}></td>
          </tr>`;
      })
      .join('');

    pv.innerHTML = `
      ${photoHtml(r)}
      <h2 style="margin-top: 0">Privileges of ${E(r.username || 'new user')}</h2>
      ${admin ? '<p class="pos">Admin – all privileges.</p>' : ''}
      <table class="simple">
        <tr><th>Module</th><th>View</th><th>Edit</th></tr>
        ${rows}
      </table>
      ${
        canEdit && !admin
          ? `<div class="bar">
               <button id="pall">All view</button>
               <button id="pedit">All edit</button>
               <button id="pnone">None</button>
             </div>`
          : ''
      }`;

    const set = (mod, key, val) => {
      let p = r.privileges.find((x) => x.module === mod);
      if (!p) {
        p = { module: mod, can_view: 0, can_edit: 0 };
        r.privileges.push(p);
      }
      p[key] = val ? 1 : 0;
      if (key === 'can_edit' && val) p.can_view = 1;
      if (key === 'can_view' && !val) p.can_edit = 0;
      if (r._st === '') r._st = 'dirty';
      grid.updateRowState(r);
    };

    pv.onchange = (e) => {
      const c = e.target;
      if (c.dataset.m) {
        set(c.dataset.m, c.dataset.p, c.checked);
        details(r);
      }
    };

    const bulk = (view, edit) => {
      modules.forEach(([k]) => {
        set(k, 'can_view', view);
        set(k, 'can_edit', edit);
      });
      details(r);
    };
    pv.querySelector('#pall')?.addEventListener('click', () => bulk(1, 0));
    pv.querySelector('#pedit')?.addEventListener('click', () => bulk(1, 1));
    pv.querySelector('#pnone')?.addEventListener('click', () => bulk(0, 0));

    bindPhoto(pv, r);
  }

  // ------------------------------------------------------------ load / save
  async function load() {
    grid.setRows(await App.api('/api/users'));
    details(null);
  }

  async function save() {
    const ch = grid.getChanges();
    if (!ch.rows.length && !ch.deleted.length) {
      App.toast('Nothing to save');
      return;
    }
    try {
      await App.api('/api/users', { method: 'PUT', body: ch });
      App.toast('Saved', 'ok');
      await load();
    } catch (e) {
      App.fail(e);
    }
  }

  if (canEdit) {
    m.querySelector('#add').onclick = () => grid.addRow();
    m.querySelector('#del').onclick = async () => {
      if (grid.selected() && (await App.confirm('Delete the selected user? Stored when you click Save.'))) {
        grid.deleteSelected();
      }
    };
    m.querySelector('#save').onclick = save;
  }

  m.querySelector('#rl').onclick = async () => {
    if (!grid.isDirty() || (await App.confirm('Discard changes?'))) load().catch(App.fail);
  };

  load().catch(App.fail);
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
