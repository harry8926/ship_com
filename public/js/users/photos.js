import { App } from '../core/app.js';

const E = App.esc;

export function createPhotos({ canEdit, me, grid, details }) {
  // photo of the selected user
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
    av.innerHTML = r.photo ? `<img src="/uploads/${E(r.photo)}" alt="">` : E((r.full_name || r.username || '?').trim()[0].toUpperCase());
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

  return { photoHtml, bindPhoto };
}
