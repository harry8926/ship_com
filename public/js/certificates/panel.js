import { setupTiles } from './tiles.js';
import { App } from '../core/app.js';
import { TablePanel } from '../grid/table-panel.js';
import { openGallery } from './gallery.js';
import { imgsOf, url } from './images.js';

const E = App.esc;

export function certPanel(kind, { lk, shipOpts, qp, expCls, isImg, today }) {
  function open(row) {
    return openGallery(row, { p, resource, kind, ownerName, typeName, expCls, isImg, apply });
  }
  const host = document.getElementById('tab-' + kind);
  const types = lk.certTypes.filter((c) => c.kind === kind);
  const ownerKey = kind === 'ship' ? 'ship_id' : 'employee_id';
  const resource = kind === 'ship' ? 'ship_certs' : 'marine_certs';
  const txOpts = lk.transactions
    .map((x) => `<option value="${x.id}">${E((lk.ships.find((s) => s.id === x.ship_id) || {}).name)} · ${E(x.sailing_no)}</option>`)
    .join('');
  const fbar = document.createElement('div');
  fbar.className = 'card bar';
  fbar.innerHTML = `<label>Ship <select data-f="ship_id"><option value="">all</option>${shipOpts}</select></label>
    ${
      kind === 'marine'
        ? `<label>Sailing transaction <select data-f="transaction_id"><option value="">all</option>${txOpts}</select></label>
    <label>Marine <select data-f="employee_id"><option value="">all</option>${lk.employees
      .map((e) => `<option value="${e.id}">${E(e.name)}</option>`)
      .join('')}</select></label>`
        : ''
    }
    <label>Type <select data-f="type_id"><option value="">all</option>${types
      .map((c) => `<option value="${c.id}">${E(c.name)}</option>`)
      .join('')}</select></label>
    <label>Expiring within <select data-f="expiring"><option value="">–</option><option value="30">1 month</option><option value="90">3 months</option><option value="180">6 months</option></select></label>
    <span class="sp"></span><div class="certificate-view tabs view seg" role="group" aria-label="View"><button data-v="table" title="List view" aria-label="List view">${App.icon(
      'list',
    )}</button><button data-v="tiles" title="Grid view (images)" aria-label="Grid view">${App.icon('grid')}</button></div>
    <button class="zip">${App.icon('download')} Images as zip (by type)</button>`;
  host.appendChild(fbar);
  const fv = () => Object.fromEntries([...fbar.querySelectorAll('[data-f]')].map((e) => [e.dataset.f, e.value]));
  if (kind === 'marine' && qp.get('transaction_id')) fbar.querySelector('[data-f=transaction_id]').value = qp.get('transaction_id');
  const ownerOpts = kind === 'ship' ? App.opts(lk.ships) : App.opts(lk.employees);
  const ownerName = (r) => (ownerOpts.find((o) => o.v === r[ownerKey]) || {}).l || '';
  const typeName = (r) => (types.find((c) => c.id === r.type_id) || {}).name || '';
  const initBtn = document.createElement('button');
  initBtn.innerHTML = `${App.icon('plus')}Init`;
  initBtn.title = `Add missing certificate types for the selected ${kind}`;
  initBtn.onclick = async () => {
    const owner = Number(fv()[ownerKey] || p.grid.selected()?.[ownerKey]);
    if (!owner) {
      App.toast(`Select a ${kind} in the filter or select a certificate row first`);
      fbar.querySelector(`[data-f="${ownerKey}"]`).focus();
      return;
    }
    if (!types.length) {
      App.toast(`No ${kind} certificate types defined in Settings`);
      return;
    }
    initBtn.disabled = true;
    try {
      // Type and expiry filters can hide certificates already on file.
      const existing = await App.api(`/api/r/${resource}?${App.qs({ [ownerKey]: owner })}`);
      const present = new Set(existing.map((r) => r.type_id));
      for (const row of p.grid.rows) {
        if (row[ownerKey] === owner) present.add(row.type_id);
      }
      const missing = types.filter((type) => !present.has(type.id));
      if (!missing.length) {
        App.toast('All certificate types are already present');
        return;
      }
      p.grid.appendRows(
        missing.map((type) => ({
          [ownerKey]: owner,
          type_id: type.id,
          name: type.name,
          sort_order: type.sort_order ?? 0,
        })),
      );
      tiles();
      App.toast(`Added ${missing.length} certificate(s) for ${ownerName({ [ownerKey]: owner })}. Click Save to keep them.`, 'ok');
    } catch (e) {
      App.fail(e);
    } finally {
      initBtn.disabled = false;
    }
  };
  const photoBtn = document.createElement('button');
  photoBtn.innerHTML = `${App.icon('image')} Images / details`;
  photoBtn.onclick = () => {
    const r = p.grid.selected();
    if (r) open(r);
    else App.toast('Select a row');
  };
  const p = new TablePanel({
    host,
    resource,
    module: 'certificates',
    export: ['xlsx', 'docx'],
    extra: App.can('certificates', true) ? [initBtn, photoBtn] : photoBtn,
    params: fv,
    onDblClick: (r) => open(r),
    rowClass: expCls,
    exportTitle: () => (kind === 'ship' ? 'Ship certificates' : 'Marine certificates'),
    newRow: () => {
      const f = fv();
      return kind === 'ship'
        ? { ship_id: f.ship_id ? Number(f.ship_id) : null }
        : { employee_id: f.employee_id ? Number(f.employee_id) : null };
    },
    onLoad: () => tiles(),
    onCellClick: (r, c) => {
      if (c && c.key === 'photo') open(r);
    },
    columns: [
      {
        key: 'photo',
        title: 'Images',
        type: 'readonly',
        width: 64,
        render: (r) => {
          const n = imgsOf(r).length;
          return n
            ? `<span class="imgn">${
                isImg(r.photo) ? `<img class="certificate-thumb thumb" src="${url(r.photo)}" alt="" loading="lazy">` : App.icon('file')
              }${n > 1 ? '+' + (n - 1) : ''}</span>`
            : `<span class="imgn">${App.icon('upload')}</span>`;
        },
      },
      { key: ownerKey, title: kind === 'ship' ? 'Ship' : 'Marine', type: 'select', options: ownerOpts, width: 130 },
      { key: 'type_id', title: 'Certificate type', type: 'select', options: App.opts(types), width: 170 },
      { key: 'name', title: 'Certificate name', width: 170 },
      { key: 'number', title: 'Number', width: 100 },
      { key: 'issuer', title: 'Issued by', width: 120 },
      { key: 'issue_date', title: 'Issue date', type: 'date' },
      { key: 'expire_date', title: 'Expire date', type: 'date' },
      { key: 'sort_order', title: 'Showing order', type: 'int', width: 60 },
      { key: 'note', title: 'Note', width: 140 },
    ],
  });
  const tiles = setupTiles({ host, kind, fbar, today, p, isImg, expCls, typeName, ownerName, open, apply, resource });
  fbar.addEventListener('change', (e) => {
    if (e.target.dataset.f) p.load(true);
  });
  fbar.querySelector('.zip').onclick = () => {
    const f = fv();
    if (kind === 'ship' && !f.ship_id) {
      App.toast('Select a ship', 'err');
      return;
    }
    if (kind === 'marine' && !f.ship_id && !f.transaction_id) {
      App.toast('Select a ship or a sailing transaction', 'err');
      return;
    }
    App.download(
      '/api/certs/zip?' +
        App.qs({
          kind,
          ship_id: kind === 'marine' && f.transaction_id ? '' : f.ship_id,
          transaction_id: kind === 'marine' ? f.transaction_id : '',
          type_id: f.type_id,
        }),
    );
  };
  // keep the row in step with the server's image list (the first image is the cover)
  function apply(row, list) {
    row.images = list.map((x) => x.file).join('|') || null;
    row.photo = list[0] ? list[0].file : null;
    p.grid.updateCell(row, 'photo');
    tiles();
  }

  return p;
}
