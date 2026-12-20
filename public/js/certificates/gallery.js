import { App } from '../core/app.js';
import { url, accepted, uploadFiles } from './images.js';

const E = App.esc;

export async function openGallery(row, { p, resource, kind, ownerName, typeName, expCls, isImg, apply }) {
  const ro = !p.canEdit;
  let list = row.id
    ? await App.api(`/api/cert-images/${resource}/${row.id}`).catch((e) => {
        App.fail(e);
        return [];
      })
    : [];
  let cur = 0;
  const f = document.createElement('div');
  f.className = 'gallery';
  f.innerHTML = `<div><div class="main"></div><p class="muted image-position" role="status"></p><div class="thumbs"></div></div>
    <div class="meta"><dl><dt>${kind === 'ship' ? 'Ship' : 'Marine'}</dt><dd>${E(ownerName(row))}</dd><dt>Type</dt><dd>${E(
    typeName(row) || '–',
  )}</dd>
    <dt>Name</dt><dd>${E(row.name || '–')}</dd><dt>Number</dt><dd>${E(row.number || '–')}</dd><dt>Issued by</dt><dd>${E(
    row.issuer || '–',
  )}</dd>
    <dt>Issue date</dt><dd>${E(App.fd(row.issue_date) || '–')}</dd><dt>Expire date</dt><dd class="${expCls(row) ? 'neg' : ''}">${E(
    App.fd(row.expire_date) || '–',
  )}</dd></dl>
    ${
      ro
        ? ''
        : `<div class="drop" tabindex="0">${App.icon(
            'upload',
          )}<b>Drag &amp; drop images here</b><br><span>or click to choose · several files at once · images or PDF, max 15 MB each</span>
      <input type="file" multiple accept="image/*,application/pdf" hidden><progress class="hidden" max="1" value="0"></progress></div>
      <div class="bar"><button class="cover">${App.icon('star')} Make cover</button><button class="ml" title="Move left">${App.icon(
            'left',
          )}</button>
      <button class="mr" title="Move right">${App.icon('right')}</button><button class="danger del">${App.icon(
            'trash',
          )} Delete image</button></div>
      <p class="muted">The first image is the cover shown in tiles and tables.</p>`
    }</div>`;
  const mainEl = f.querySelector('.main'),
    th = f.querySelector('.thumbs');
  const position = f.querySelector('.image-position');
  function show() {
    cur = Math.max(0, Math.min(cur, list.length - 1));
    const im = list[cur];
    position.textContent = im ? `Image ${cur + 1} of ${list.length}` : '';
    mainEl.innerHTML = !im
      ? `<div class="certificate-empty muted">${App.icon('image')}<br>No images yet</div>`
      : isImg(im.file)
      ? `<a href="${url(im.file)}" target="_blank" title="Open full size"><img src="${url(im.file)}" alt=""></a>`
      : `<a class="btn" href="${url(im.file)}" target="_blank">${App.icon('file')} Open PDF ${E(im.orig_name || '')}</a>`;
    if (list.length > 1)
      mainEl.insertAdjacentHTML(
        'beforeend',
        `<button class="nav l">${App.icon('left')}</button><button class="nav r">${App.icon('right')}</button>`,
      );
    th.innerHTML = list
      .map(
        (x, i) =>
          `<div class="th ${i === cur ? 'on' : ''}" data-i="${i}" title="${E(x.orig_name || '')}">${
            isImg(x.file) ? `<img src="${url(x.file)}" alt="">` : 'PDF'
          }${i === 0 ? '<span class="cv">cover</span>' : ''}</div>`,
      )
      .join('');
    f.querySelectorAll('.cover,.ml,.mr,.del').forEach((b) => (b.disabled = !im));
  }
  mainEl.onclick = (e) => {
    const b = e.target.closest('.nav');
    if (b) {
      cur = (cur + (b.classList.contains('l') ? -1 : 1) + list.length) % list.length;
      show();
    }
  };
  th.onclick = (e) => {
    const t = e.target.closest('.th');
    if (t) {
      cur = Number(t.dataset.i);
      show();
    }
  };
  const reorder = async (ids, at) => {
    list = await App.api(`/api/cert-images/${resource}/${row.id}/order`, { method: 'PUT', body: { ids } });
    cur = at;
    apply(row, list);
    show();
  };
  const move = (to) => {
    const ids = list.map((x) => x.id);
    const [x] = ids.splice(cur, 1);
    ids.splice(to, 0, x);
    return reorder(ids, to);
  };
  if (!ro) {
    const drop = f.querySelector('.drop'),
      inp = drop.querySelector('input'),
      prog = drop.querySelector('progress');
    const send = async (files) => {
      files = accepted(files);
      if (!row.id) {
        App.toast('Save the certificate row first, then add images', 'err');
        return;
      }
      if (!files.length) {
        App.toast('Only images or PDF files', 'err');
        return;
      }
      prog.classList.remove('hidden');
      prog.value = 0;
      try {
        list = await uploadFiles(resource, row, files, (v) => (prog.value = v));
        cur = list.length - 1;
        apply(row, list);
        show();
        App.toast(`${files.length} file(s) uploaded`, 'ok');
      } catch (e) {
        App.fail(e);
      } finally {
        prog.classList.add('hidden');
        inp.value = '';
      }
    };
    drop.onclick = (e) => {
      if (e.target !== inp) inp.click();
    };
    drop.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        inp.click();
      }
    };
    inp.onchange = () => send(inp.files);
    drop.ondragover = (e) => {
      e.preventDefault();
      drop.classList.add('over');
    };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      send(e.dataTransfer.files);
    };
    // dropping anywhere on the dialog works too
    f.addEventListener('dragover', (e) => e.preventDefault());
    f.addEventListener('drop', (e) => {
      if (!drop.contains(e.target)) {
        e.preventDefault();
        send(e.dataTransfer.files);
      }
    });
    f.querySelector('.cover').onclick = () => cur > 0 && move(0).catch(App.fail);
    f.querySelector('.ml').onclick = () => cur > 0 && move(cur - 1).catch(App.fail);
    f.querySelector('.mr').onclick = () => cur < list.length - 1 && move(cur + 1).catch(App.fail);
    f.querySelector('.del').onclick = async () => {
      if (!list[cur] || !(await App.confirm('Delete this image?'))) return;
      try {
        list = await App.api(`/api/cert-images/${resource}/${row.id}/${list[cur].id}`, { method: 'DELETE' });
        apply(row, list);
        show();
      } catch (e) {
        App.fail(e);
      }
    };
  }
  show();
  const dlg = App.dialog({ title: `${typeName(row) || 'Certificate'}${row.name ? ' – ' + row.name : ''}`, body: f, width: '1040px' });
  dlg.el.addEventListener('keydown', (e) => {
    if (list.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.matches('input')) {
      cur = (cur + (e.key === 'ArrowLeft' ? -1 : 1) + list.length) % list.length;
      show();
    }
  });
}
