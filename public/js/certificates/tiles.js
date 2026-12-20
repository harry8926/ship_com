import { App } from '../core/app.js';
import { imgsOf, url, accepted, uploadFiles } from './images.js';

const E = App.esc;

export function setupTiles({ host, kind, fbar, today, p, isImg, expCls, typeName, ownerName, open, apply, resource }) {
  const tileHost = document.createElement('div');
  tileHost.className = 'tiles hidden';
  host.appendChild(tileHost);
  let mode = localStorage.getItem('certView.' + kind) || 'table';
  const viewTabs = fbar.querySelector('.view');
  const daysLeft = (d) => Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
  function tiles() {
    viewTabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
    const tv = mode === 'tiles';
    p.grid.wrap.classList.toggle('hidden', tv);
    tileHost.classList.toggle('hidden', !tv);
    if (!tv) return;
    tileHost.innerHTML =
      p.grid.rows
        .map((r) => {
          const im = imgsOf(r),
            pics = im.filter(isImg),
            c = expCls(r);
          const chip = !r.expire_date
            ? ''
            : c === 'warn'
            ? '<span class="chip warn">Expired</span>'
            : c === 'soon'
            ? `<span class="chip soon">${daysLeft(r.expire_date)} days left</span>`
            : '<span class="chip ok">Valid</span>';
          return `<div class="tile" data-k="${r._k}"><div class="ph">
        ${
          pics[0]
            ? `<img class="first" src="${url(pics[0])}" alt="" loading="lazy">`
            : `<div class="none">${App.icon(im.length ? 'file' : 'image')}${
                im.length ? 'PDF document' : p.canEdit ? 'Drop images here' : 'No image'
              }</div>`
        }
        ${pics[1] ? `<img class="second" src="${url(pics[1])}" alt="" loading="lazy">` : ''}
        ${chip}${im.length ? `<span class="cnt">${App.icon('image')}${im.length}</span>` : ''}
        ${
          im.length > 1
            ? `<div class="dots">${im
                .slice(0, 6)
                .map(() => '<i></i>')
                .join('')}</div>`
            : ''
        }</div>
        <div class="cap"><div class="t">${E(r.name || typeName(r) || 'Certificate')}</div><div class="o">${E(ownerName(r))}${
            r.name && typeName(r) ? ' · ' + E(typeName(r)) : ''
          }</div>
        <div class="row"><span class="exp ${c === 'warn' ? 'warn' : ''}">${
            r.expire_date ? E(App.fd(r.expire_date)) : '—'
          }</span><span class="no">${r.number ? 'No. ' + E(r.number) : ''}</span></div></div></div>`;
        })
        .join('') || '<p class="muted">No certificates</p>';
  }
  tileHost.onclick = (e) => {
    const t = e.target.closest('.tile');
    if (t) open(p.grid.rows.find((r) => r._k === Number(t.dataset.k)));
  };
  // drop files straight onto a tile
  tileHost.addEventListener('dragover', (e) => {
    const t = e.target.closest('.tile');
    if (t && p.canEdit) {
      e.preventDefault();
      tileHost.querySelectorAll('.drag').forEach((x) => x !== t && x.classList.remove('drag'));
      t.classList.add('drag');
    }
  });
  tileHost.addEventListener('dragleave', (e) => {
    const t = e.target.closest('.tile');
    if (t && !t.contains(e.relatedTarget)) t.classList.remove('drag');
  });
  tileHost.addEventListener('drop', async (e) => {
    const t = e.target.closest('.tile');
    if (!t || !p.canEdit) return;
    e.preventDefault();
    t.classList.remove('drag');
    const r = p.grid.rows.find((x) => x._k === Number(t.dataset.k));
    const files = accepted(e.dataTransfer.files);
    if (!r.id) {
      App.toast('Save the certificate first', 'err');
      return;
    }
    if (!files.length) {
      App.toast('Only images or PDF files', 'err');
      return;
    }
    try {
      apply(r, await uploadFiles(resource, r, files));
      App.toast(`${files.length} file(s) uploaded`, 'ok');
    } catch (er) {
      App.fail(er);
    }
  });
  viewTabs.onclick = (e) => {
    const b = e.target.closest('button[data-v]');
    if (b) {
      mode = b.dataset.v;
      localStorage.setItem('certView.' + kind, mode);
      tiles();
    }
  };
  return tiles;
}
