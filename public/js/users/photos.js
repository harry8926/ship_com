import { api, fail, toast } from '../core/api.js';
import { confirmBox, dialog } from '../core/dialogs.js';
import { Util } from '../core/util.js';

const avatars = {
  male: '/assets/svg/avatar-male.svg',
  female: '/assets/svg/avatar-female.svg',
};

function selection(user) {
  return user.avatar || (user.photo ? 'photo' : 'male');
}

export function picture(user) {
  const key = selection(user);
  return key === 'photo' ? '/uploads/' + user.photo : avatars[key];
}

export function photoHtml(user, canEdit) {
  const preview = `<img src="${Util.escapeHtml(picture(user))}" alt="Profile picture">`;
  if (!canEdit) return `<div class="user-photo">${preview}</div>`;
  const option = (key, title, src) =>
    `<button type="button" data-avatar="${key}" aria-pressed="${selection(user) === key}">
       <img src="${Util.escapeHtml(src)}" alt="">${title}
     </button>`;
  return `<div class="user-photo">
    ${preview}
    <div class="acts">
      <div class="avatar-options" role="group" aria-label="Profile picture">
        ${option('male', 'Male', avatars.male)}
        ${option('female', 'Female', avatars.female)}
        ${user.photo ? option('photo', 'Photo', '/uploads/' + user.photo) : ''}
      </div>
      ${user.id ? `<div class="avatar-actions">
        <button type="button" data-upload>${user.photo ? 'Change photo' : 'Upload photo'}</button>
        <input type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/bmp" hidden>
        ${user.photo ? '<button type="button" data-remove class="danger">Remove photo</button>' : ''}
      </div><small class="muted">JPEG, PNG, GIF, WebP or BMP · max 15 MB</small>`
      : '<small class="muted">Save this user before uploading a photo.</small>'}
    </div>
  </div>`;
}

export function bindPhoto(host, user, redraw) {
  const panel = host.querySelector('.user-photo');
  const file = panel.querySelector('input[type=file]');
  const url = '/api/photo/users/' + user.id;
  async function change(options) {
    panel.inert = true;
    try {
      const result = user.id ? await api(url, options) : options.body;
      if (options.method === 'POST') {
        user.photo = result.photo;
        user.avatar = null;
      } else if (options.method === 'DELETE') user.photo = null;
      else user.avatar = result.avatar;
      if (user.id) {
        const { id, avatar, photo } = user;
        window.dispatchEvent(new CustomEvent('userpicturechange', { detail: { id, avatar, photo } }));
        toast('Profile picture saved', 'ok');
      }
      redraw();
    } catch (error) {
      fail(error);
    } finally {
      panel.inert = false;
    }
  }

  panel.querySelectorAll('[data-avatar]').forEach((button) => {
    button.onclick = () => {
      const key = button.dataset.avatar;
      if (key !== selection(user)) change({ method: 'PUT', body: { avatar: key === 'photo' ? null : key } });
    };
  });
  if (!file) return;
  panel.querySelector('[data-upload]').onclick = () => file.click();
  file.onchange = () => {
    if (!file.files.length) return;
    const body = new FormData();
    body.append('photo', file.files[0]);
    file.value = '';
    change({ method: 'POST', body });
  };
  panel.querySelector('[data-remove]')?.addEventListener('click', async () => {
    if (await confirmBox('Remove the uploaded photo?')) change({ method: 'DELETE' });
  });
}

export function setupOwnPicture(button, user) {
  const img = button.querySelector('img');
  img.src = picture(user);
  window.addEventListener('userpicturechange', ({ detail }) => {
    if (detail.id !== user.id) return;
    Object.assign(user, detail);
    img.src = picture(user);
  });
  button.onclick = () => {
    const { body } = dialog({ title: 'My profile picture', body: '' });
    function render() {
      body.innerHTML = photoHtml(user, true);
      bindPhoto(body, user, render);
    }
    render();
  };
}
