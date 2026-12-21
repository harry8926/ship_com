import { fail, toast, api } from './api.js';
import { Util } from './util.js';

const esc = Util.escapeHtml;
// modal dialog; buttons: [{label, cls, onClick -> false keeps it open}]
function dialog({ title, body, buttons = [{ label: 'Close' }], width }) {
  const d = document.createElement('dialog');
  d.innerHTML = `<div class="dh"></div><div class="db"></div><div class="df"></div>`;
  d.querySelector('.dh').textContent = title;
  if (width) d.style.width = width;
  const b = d.querySelector('.db');
  if (typeof body === 'string') b.innerHTML = body;
  else b.appendChild(body);
  const f = d.querySelector('.df');
  for (const bt of buttons) {
    const e = document.createElement('button');
    e.textContent = bt.label;
    if (bt.cls) e.className = bt.cls;
    e.onclick = async () => {
      try {
        if ((await (bt.onClick ? bt.onClick(d) : true)) !== false) close();
      } catch (er) {
        fail(er);
      }
    };
    f.appendChild(e);
  }
  const close = () => {
    d.close();
    d.remove();
  };
  d.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  document.body.appendChild(d);
  d.showModal();
  return { el: d, body: b, close };
}
const confirmBox = (msg) =>
  new Promise((res) => {
    const { el } = dialog({
      title: 'Please confirm',
      body: `<p>${esc(msg)}</p>`,
      buttons: [
        { label: 'Cancel', onClick: () => res(false) },
        { label: 'OK', cls: 'pri', onClick: () => res(true) },
      ],
    });
    el.addEventListener('cancel', () => res(false), { once: true });
  });

function changePassword() {
  const f = document.createElement('div');
  f.innerHTML =
    '<div class="password-fields form"><label>Current password</label><input type="password" id="pwo"><label>New password</label><input type="password" id="pwn"><label>Repeat</label><input type="password" id="pwr"></div>';
  dialog({
    title: 'Change password',
    body: f,
    buttons: [
      { label: 'Cancel' },
      {
        label: 'Change',
        cls: 'pri',
        onClick: async () => {
          if (f.querySelector('#pwn').value !== f.querySelector('#pwr').value) {
            toast('Passwords do not match', 'err');
            return false;
          }
          await api('/api/me/password', {
            method: 'PUT',
            body: { old: f.querySelector('#pwo').value, new: f.querySelector('#pwn').value },
          });
          toast('Password changed', 'ok');
        },
      },
    ],
  });
}

// tabs: container with <button data-tab="x"> and panels with id="tab-x"
function tabs(container, onShow) {
  const btns = [...container.querySelectorAll('button[data-tab]')];
  const show = (name) => {
    btns.forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    btns.forEach((b) => document.getElementById('tab-' + b.dataset.tab).classList.toggle('hidden', b.dataset.tab !== name));
    history.replaceState(null, '', '#' + name);
    if (onShow) onShow(name);
  };
  btns.forEach((b) => (b.onclick = () => show(b.dataset.tab)));
  const start = location.hash.slice(1);
  show(btns.some((b) => b.dataset.tab === start) ? start : btns[0].dataset.tab);
  return show;
}

export { dialog, confirmBox, changePassword, tabs };
