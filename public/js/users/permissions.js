import { App } from '../core/app.js';
import { photoHtml, bindPhoto } from './photos.js';

const E = App.esc;

export function createUserDetails({ m, canEdit, modules, grid }) {
  window.addEventListener('userpicturechange', ({ detail }) => {
    const row = grid.rows.find((r) => r.id === detail.id);
    if (!row) return;
    Object.assign(row, detail);
    grid.updateCell(row, 'photo');
    if (grid.selected() === row) details(row);
  });
  // photo + privileges of the selected user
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
      ${photoHtml(r, canEdit)}
      <h2 class="card-title-flush">Privileges of ${E(r.username || 'new user')}</h2>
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

    if (canEdit) bindPhoto(pv, r, () => {
      if (r.id) return;
      grid.updateCell(r, 'photo');
      details(r);
    });
  }

  return details;
}
