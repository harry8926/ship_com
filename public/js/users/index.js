import { picture } from './photos.js';
import { App } from '../core/app.js';
import { Grid } from '../grid/grid.js';
import { createUserDetails } from './permissions.js';

// Users of the site: their photo and their privileges per module (view / edit).
async function start() {
  const columns = Constants.USER_COLUMNS.map((column) => column.key === 'photo'
    ? { ...column, render: (row) => `<img class="thumb" src="${App.esc(picture(row))}" alt="Profile picture">` }
    : column);
  await App.init('users');
  const { modules } = await App.api('/api/me');
  const canEdit = App.can('users', true);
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
    <div class="users-columns grid2">
      <div id="ug"></div>
      <div class="card" id="pv"><p class="muted">Select a user to edit the profile picture and privileges.</p></div>
    </div>
    <p class="muted">
      Type a password only for new users or to reset a password (at least 6 characters).
      Admin users have every privilege. Save a new user before uploading the photo.
    </p>`;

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

  const details = createUserDetails({ m, canEdit, modules, grid });
  // load / save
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
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
