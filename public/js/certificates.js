// Certificates: ship technical specification, ship certificates, marine certificates (list or grid view, photos, zip by type).
/* global App, TablePanel, Grid, Constants */
(async () => {
  const { SHIP_IDENTITY_FIELDS: IDENTITY } = Constants;
  await App.init('certificates');
  const lk = await App.lookups();
  const E = App.esc;
  const qp = new URLSearchParams(location.search);
  const m = document.getElementById('main');
  m.innerHTML = `<h1>Certificates</h1><div class="tabs" id="tabs"><button data-tab="spec">Ship technical specification</button>
    <button data-tab="ship">Ship certificates</button><button data-tab="marine">Marine certificates</button></div>
    <div id="tab-spec"></div><div id="tab-ship"></div><div id="tab-marine"></div>`;
  const today = App.today();
  const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const expCls = (r) => (!r.expire_date ? '' : r.expire_date < today ? 'warn' : r.expire_date <= soon ? 'soon' : '');
  const isImg = (p) => p && /\.(jpe?g|png|gif|webp|bmp)$/i.test(p);
  const shipOpts = lk.ships.map((s) => `<option value="${s.id}">${E(s.name)}</option>`).join('');

  // ---------------- ship technical specification
  // show order: the order of the ships in every list, button bar, chart and map of the site
  const moveBtn = (dir) => Object.assign(document.createElement('button'), {
    innerHTML: `${App.icon(dir < 0 ? 'up' : 'down')}${dir < 0 ? 'Up' : 'Down'}`, title: `Move the selected ship ${dir < 0 ? 'up' : 'down'} in the show order`,
    onclick: () => {
      const g = spec.grid, r = g.selected();
      if (!r) { App.toast('Select a ship first (click the row number)'); return; }
      const i = g.rows.indexOf(r), j = i + dir;
      if (j < 0 || j >= g.rows.length) return;
      g.rows.splice(i, 1); g.rows.splice(j, 0, r);
      // renumber 1, 2, 3 … and mark the changed rows for saving
      g.rows.forEach((x, k) => { if (Number(x.sort_order) !== k + 1) { x.sort_order = k + 1; if (x._st === '') x._st = 'dirty'; } });
      g.render();
      App.toast('Click Save to store the new order');
    },
  });
  // identity columns + one column per specification item (Settings → Specification items).
  // The item values are stored as JSON text in ships.specs, keyed by abbreviation: {"GT":29500,"LOA":183.2}
  const items = lk.specItems || [];
  const SK = (it) => `spec_${it.abbrev}`;
  const unitOf = (it) => (it.unit ? ` (${it.unit})` : '');
  const gridType = (it) => (it.kind === 'number' ? 'number' : it.kind === 'date' ? 'date' : 'text');
  const parseSpecs = (text) => {
    try {
      const o = JSON.parse(text || '{}');
      return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch {
      return {};
    }
  };
  // JSON of a row: the stored JSON (keeps items this page does not know yet), overwritten by the given values
  const packSpecs = (stored, values) => {
    const o = parseSpecs(stored);
    for (const it of items) {
      if (!(it.abbrev in values)) continue;
      const v = values[it.abbrev];
      if (v === null || v === undefined || String(v).trim() === '') delete o[it.abbrev];
      else o[it.abbrev] = v;
    }
    return Object.keys(o).length ? JSON.stringify(o) : null;
  };

  const editBtn = Object.assign(document.createElement('button'), {
    innerHTML: `${App.icon('edit')}Edit ship…`, title: 'Edit the whole specification of the selected ship (or double-click a row)',
    onclick: () => {
      const r = spec.grid.selected();
      if (!r) { App.toast('Select a ship first (click the row number)'); return; }
      editShip(r);
    },
  });
  const itemsLink = Object.assign(document.createElement('a'), {
    className: 'btn', href: '/settings.html#spec', innerHTML: `${App.icon('settings')}Specification items`,
    title: 'Add, rename or reorder the items of the specification (Settings)',
  });

  const spec = new TablePanel({
    host: '#tab-spec', resource: 'ships', module: 'certificates',
    extra: [
      ...(App.can('certificates', true) ? [moveBtn(-1), moveBtn(1)] : []),
      editBtn,
      ...(App.can('settings', true) ? [itemsLink] : []),
    ],
    afterSave: () => App.lookups(true),
    columns: [
      { key: 'sort_order', title: 'Show order', type: 'int', width: 70 },
      ...IDENTITY.map(([key, title, width = 90]) => ({ key, title, width })),
      ...items.map((it) => ({
        key: SK(it), title: `${it.name}${unitOf(it)}`, tip: `${it.abbrev}${it.grp ? ' · ' + it.grp : ''}`,
        type: gridType(it), width: it.kind === 'text' ? 120 : 85,
      })),
      { key: 'note', title: 'Note', width: 150 },
    ],
    // JSON → one cell per item, and back when saving
    mapRows: (rows) => rows.map((r) => {
      const o = parseSpecs(r.specs);
      return { ...r, ...Object.fromEntries(items.map((it) => [SK(it), o[it.abbrev] ?? null])) };
    }),
    beforeSave: (ch) => ch.rows.forEach((r) => {
      r.specs = packSpecs(r.specs, Object.fromEntries(items.map((it) => [it.abbrev, r[SK(it)]])));
      items.forEach((it) => delete r[SK(it)]);
    }),
    onDblClick: (r) => editShip(r),
  });

  // the whole specification of one ship in a dialog, grouped like Settings → Specification items
  function editShip(row) {
    if (!row.id) { App.toast('Save the new ship first'); return; }
    if (spec.grid.isDirty()) { App.toast('Save or reload the table first', 'err'); return; }
    const canEdit = App.can('certificates', true);
    const dis = canEdit ? '' : ' disabled';
    const groups = [];
    for (const it of items) {
      const g = it.grp || 'Other';
      let grp = groups.find((x) => x.name === g);
      if (!grp) groups.push((grp = { name: g, items: [] }));
      grp.items.push(it);
    }
    const input = (name, value, type = 'text', extra = '') =>
      `<input name="${E(name)}" type="${type}" value="${E(value ?? '')}"${type === 'number' ? ' step="any"' : ''}${extra}${dis}>`;
    const pair = (label, html, hint = '') => `<label title="${E(hint)}">${label}</label><span class="spec-in">${html}</span>`;
    const f = document.createElement('form');
    f.className = 'spec-form';
    f.onsubmit = () => false;
    f.innerHTML = `
      <h3>Identity</h3>
      <div class="form">${IDENTITY.map(([key, title]) => pair(E(title) + (key === 'name' ? ' *' : ''), input(key, row[key]))).join('')}</div>
      ${groups.map((g) => `
        <h3>${E(g.name)}</h3>
        <div class="form">${g.items.map((it) => pair(
          `${E(it.name)} <small class="muted">${E(it.abbrev)}</small>`,
          `${input('spec:' + it.abbrev, row[SK(it)], gridType(it) === 'text' ? 'text' : gridType(it))}${it.unit ? `<span class="muted">${E(it.unit)}</span>` : ''}`,
          it.abbrev,
        )).join('')}</div>`).join('')}
      <h3>Note</h3>
      <div class="form">${pair('Note', input('note', row.note))}</div>
      ${items.length ? '' : '<p class="muted">No specification items yet: add them in Settings → Specification items.</p>'}`;

    App.dialog({
      title: `${row.name || 'Ship'} – technical specification`, body: f, width: '880px',
      buttons: canEdit ? [{ label: 'Cancel' }, { label: 'Save', cls: 'pri', onClick: async () => {
        const val = (n) => f.elements[n].value.trim();
        if (!val('name')) { App.toast('Ship name is required', 'err'); return false; }
        const values = Object.fromEntries(items.map((it) => [it.abbrev, val('spec:' + it.abbrev)]));
        const out = { id: row.id, sort_order: row.sort_order, note: val('note'), specs: packSpecs(row.specs, values) };
        IDENTITY.forEach(([key]) => { out[key] = val(key); });
        await App.api('/api/r/ships', { method: 'PUT', body: { rows: [out], deleted: [] } });
        App.toast('Saved', 'ok');
        await spec.load();
        App.lookups(true);
      } }] : [{ label: 'Close' }],
    });
    setTimeout(() => f.elements.name && f.elements.name.focus(), 50);
  }

  // ---------------- certificate panels
  const imgsOf = (r) => (r.images ? String(r.images).split('|').filter(Boolean) : []);
  const url = (f) => '/uploads/' + f.split('/').map(encodeURIComponent).join('/');
  // upload with progress (XHR), files from a picker or a drop
  function uploadFiles(resource, row, files, onProgress) {
    return new Promise((resolve, reject) => {
      const fd = new FormData();
      [...files].forEach((f) => fd.append('files', f));
      const x = new XMLHttpRequest();
      x.open('POST', `/api/cert-images/${resource}/${row.id}`);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      x.onload = () => { let d; try { d = JSON.parse(x.responseText); } catch { d = {}; } if (x.status >= 200 && x.status < 300) resolve(d); else reject(new Error(d.error || x.statusText)); };
      x.onerror = () => reject(new Error('Upload failed'));
      x.send(fd);
    });
  }
  const accepted = (files) => [...files].filter((f) => /^image\//.test(f.type) || f.type === 'application/pdf');

  function certPanel(kind) {
    const host = document.getElementById('tab-' + kind);
    const types = lk.certTypes.filter((c) => c.kind === kind);
    const ownerKey = kind === 'ship' ? 'ship_id' : 'employee_id';
    const resource = kind === 'ship' ? 'ship_certs' : 'marine_certs';
    const txOpts = lk.transactions.map((x) => `<option value="${x.id}">${E((lk.ships.find((s) => s.id === x.ship_id) || {}).name)} · ${E(x.sailing_no)}</option>`).join('');
    const fbar = document.createElement('div');
    fbar.className = 'card bar';
    fbar.innerHTML = `<label>Ship <select data-f="ship_id"><option value="">all</option>${shipOpts}</select></label>
      ${kind === 'marine' ? `<label>Sailing transaction <select data-f="transaction_id"><option value="">all</option>${txOpts}</select></label>
      <label>Marine <select data-f="employee_id"><option value="">all</option>${lk.employees.map((e) => `<option value="${e.id}">${E(e.name)}</option>`).join('')}</select></label>` : ''}
      <label>Type <select data-f="type_id"><option value="">all</option>${types.map((c) => `<option value="${c.id}">${E(c.name)}</option>`).join('')}</select></label>
      <label>Expiring within <select data-f="expiring"><option value="">–</option><option value="30">1 month</option><option value="90">3 months</option><option value="180">6 months</option></select></label>
      <span class="sp"></span><div class="certificate-view tabs view seg" role="group" aria-label="View"><button data-v="table" title="List view" aria-label="List view">${App.icon('list')}</button><button data-v="tiles" title="Grid view (images)" aria-label="Grid view">${App.icon('grid')}</button></div>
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
      if (!types.length) { App.toast(`No ${kind} certificate types defined in Settings`); return; }
      initBtn.disabled = true;
      try {
        // Type and expiry filters can hide certificates already on file.
        const existing = await App.api(`/api/r/${resource}?${App.qs({ [ownerKey]: owner })}`);
        const present = new Set(existing.map((r) => r.type_id));
        for (const row of p.grid.rows) {
          if (row[ownerKey] === owner) present.add(row.type_id);
        }
        const missing = types.filter((type) => !present.has(type.id));
        if (!missing.length) { App.toast('All certificate types are already present'); return; }
        p.grid.appendRows(missing.map((type) => ({
          [ownerKey]: owner, type_id: type.id, name: type.name, sort_order: type.sort_order ?? 0,
        })));
        tiles();
        App.toast(`Added ${missing.length} certificate(s) for ${ownerName({ [ownerKey]: owner })}. Click Save to keep them.`, 'ok');
      } catch (e) { App.fail(e); }
      finally { initBtn.disabled = false; }
    };
    const photoBtn = document.createElement('button');
    photoBtn.innerHTML = `${App.icon('image')} Images / details`;
    photoBtn.onclick = () => { const r = p.grid.selected(); if (r) open(r); else App.toast('Select a row'); };
    const p = new TablePanel({
      host, resource, module: 'certificates', export: ['xlsx', 'docx'], extra: App.can('certificates', true) ? [initBtn, photoBtn] : photoBtn,
      params: fv, onDblClick: (r) => open(r), rowClass: expCls,
      exportTitle: () => (kind === 'ship' ? 'Ship certificates' : 'Marine certificates'),
      newRow: () => { const f = fv(); return kind === 'ship' ? { ship_id: f.ship_id ? Number(f.ship_id) : null } : { employee_id: f.employee_id ? Number(f.employee_id) : null }; },
      onLoad: () => tiles(),
      onCellClick: (r, c) => { if (c && c.key === 'photo') open(r); },
      columns: [
        { key: 'photo', title: 'Images', type: 'readonly', width: 64, render: (r) => { const n = imgsOf(r).length; return n ? `<span class="imgn">${isImg(r.photo) ? `<img class="certificate-thumb thumb" src="${url(r.photo)}" alt="" loading="lazy">` : App.icon('file')}${n > 1 ? '+' + (n - 1) : ''}</span>` : `<span class="imgn">${App.icon('upload')}</span>`; } },
        { key: ownerKey, title: kind === 'ship' ? 'Ship' : 'Marine', type: 'select', options: ownerOpts, width: 130 },
        { key: 'type_id', title: 'Certificate type', type: 'select', options: App.opts(types), width: 170 },
        { key: 'name', title: 'Certificate name', width: 170 }, { key: 'number', title: 'Number', width: 100 }, { key: 'issuer', title: 'Issued by', width: 120 },
        { key: 'issue_date', title: 'Issue date', type: 'date' }, { key: 'expire_date', title: 'Expire date', type: 'date' },
        { key: 'sort_order', title: 'Showing order', type: 'int', width: 60 }, { key: 'note', title: 'Note', width: 140 },
      ],
    });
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
      tileHost.innerHTML = p.grid.rows.map((r) => {
        const im = imgsOf(r), pics = im.filter(isImg), c = expCls(r);
        const chip = !r.expire_date ? '' : c === 'warn' ? '<span class="chip warn">Expired</span>' : c === 'soon' ? `<span class="chip soon">${daysLeft(r.expire_date)} days left</span>` : '<span class="chip ok">Valid</span>';
        return `<div class="tile" data-k="${r._k}"><div class="ph">
          ${pics[0] ? `<img class="first" src="${url(pics[0])}" alt="" loading="lazy">` : `<div class="none">${App.icon(im.length ? 'file' : 'image')}${im.length ? 'PDF document' : p.canEdit ? 'Drop images here' : 'No image'}</div>`}
          ${pics[1] ? `<img class="second" src="${url(pics[1])}" alt="" loading="lazy">` : ''}
          ${chip}${im.length ? `<span class="cnt">${App.icon('image')}${im.length}</span>` : ''}
          ${im.length > 1 ? `<div class="dots">${im.slice(0, 6).map(() => '<i></i>').join('')}</div>` : ''}</div>
          <div class="cap"><div class="t">${E(r.name || typeName(r) || 'Certificate')}</div><div class="o">${E(ownerName(r))}${r.name && typeName(r) ? ' · ' + E(typeName(r)) : ''}</div>
          <div class="row"><span class="exp ${c === 'warn' ? 'warn' : ''}">${r.expire_date ? E(App.fd(r.expire_date)) : '—'}</span><span class="no">${r.number ? 'No. ' + E(r.number) : ''}</span></div></div></div>`;
      }).join('') || '<p class="muted">No certificates</p>';
    }
    tileHost.onclick = (e) => { const t = e.target.closest('.tile'); if (t) open(p.grid.rows.find((r) => r._k === Number(t.dataset.k))); };
    // drop files straight onto a tile
    tileHost.addEventListener('dragover', (e) => { const t = e.target.closest('.tile'); if (t && p.canEdit) { e.preventDefault(); tileHost.querySelectorAll('.drag').forEach((x) => x !== t && x.classList.remove('drag')); t.classList.add('drag'); } });
    tileHost.addEventListener('dragleave', (e) => { const t = e.target.closest('.tile'); if (t && !t.contains(e.relatedTarget)) t.classList.remove('drag'); });
    tileHost.addEventListener('drop', async (e) => {
      const t = e.target.closest('.tile'); if (!t || !p.canEdit) return;
      e.preventDefault(); t.classList.remove('drag');
      const r = p.grid.rows.find((x) => x._k === Number(t.dataset.k));
      const files = accepted(e.dataTransfer.files);
      if (!r.id) { App.toast('Save the certificate first', 'err'); return; }
      if (!files.length) { App.toast('Only images or PDF files', 'err'); return; }
      try { apply(r, await uploadFiles(resource, r, files)); App.toast(`${files.length} file(s) uploaded`, 'ok'); } catch (er) { App.fail(er); }
    });
    viewTabs.onclick = (e) => { const b = e.target.closest('button[data-v]'); if (b) { mode = b.dataset.v; localStorage.setItem('certView.' + kind, mode); tiles(); } };
    fbar.addEventListener('change', (e) => { if (e.target.dataset.f) p.load(true); });
    fbar.querySelector('.zip').onclick = () => {
      const f = fv();
      if (kind === 'ship' && !f.ship_id) { App.toast('Select a ship', 'err'); return; }
      if (kind === 'marine' && !f.ship_id && !f.transaction_id) { App.toast('Select a ship or a sailing transaction', 'err'); return; }
      App.download('/api/certs/zip?' + App.qs({ kind, ship_id: kind === 'marine' && f.transaction_id ? '' : f.ship_id, transaction_id: kind === 'marine' ? f.transaction_id : '', type_id: f.type_id }));
    };
    // keep the row in step with the server's image list (the first image is the cover)
    function apply(row, list) {
      row.images = list.map((x) => x.file).join('|') || null;
      row.photo = list[0] ? list[0].file : null;
      p.grid.updateCell(row, 'photo');
      tiles();
    }

    async function open(row) {
      const ro = !p.canEdit;
      let list = row.id ? await App.api(`/api/cert-images/${resource}/${row.id}`).catch((e) => { App.fail(e); return []; }) : [];
      let cur = 0;
      const f = document.createElement('div');
      f.className = 'gallery';
      f.innerHTML = `<div><div class="main"></div><p class="muted image-position" role="status"></p><div class="thumbs"></div></div>
        <div class="meta"><dl><dt>${kind === 'ship' ? 'Ship' : 'Marine'}</dt><dd>${E(ownerName(row))}</dd><dt>Type</dt><dd>${E(typeName(row) || '–')}</dd>
        <dt>Name</dt><dd>${E(row.name || '–')}</dd><dt>Number</dt><dd>${E(row.number || '–')}</dd><dt>Issued by</dt><dd>${E(row.issuer || '–')}</dd>
        <dt>Issue date</dt><dd>${E(App.fd(row.issue_date) || '–')}</dd><dt>Expire date</dt><dd class="${expCls(row) ? 'neg' : ''}">${E(App.fd(row.expire_date) || '–')}</dd></dl>
        ${ro ? '' : `<div class="drop" tabindex="0">${App.icon('upload')}<b>Drag &amp; drop images here</b><br><span>or click to choose · several files at once · images or PDF, max 15 MB each</span>
          <input type="file" multiple accept="image/*,application/pdf" hidden><progress class="hidden" max="1" value="0"></progress></div>
          <div class="bar"><button class="cover">${App.icon('star')} Make cover</button><button class="ml" title="Move left">${App.icon('left')}</button>
          <button class="mr" title="Move right">${App.icon('right')}</button><button class="danger del">${App.icon('trash')} Delete image</button></div>
          <p class="muted">The first image is the cover shown in tiles and tables.</p>`}</div>`;
      const mainEl = f.querySelector('.main'), th = f.querySelector('.thumbs');
      const position = f.querySelector('.image-position');
      function show() {
        cur = Math.max(0, Math.min(cur, list.length - 1));
        const im = list[cur];
        position.textContent = im ? `Image ${cur + 1} of ${list.length}` : '';
        mainEl.innerHTML = !im ? `<div class="certificate-empty muted">${App.icon('image')}<br>No images yet</div>` : isImg(im.file)
          ? `<a href="${url(im.file)}" target="_blank" title="Open full size"><img src="${url(im.file)}" alt=""></a>`
          : `<a class="btn" href="${url(im.file)}" target="_blank">${App.icon('file')} Open PDF ${E(im.orig_name || '')}</a>`;
        if (list.length > 1) mainEl.insertAdjacentHTML('beforeend', `<button class="nav l">${App.icon('left')}</button><button class="nav r">${App.icon('right')}</button>`);
        th.innerHTML = list.map((x, i) => `<div class="th ${i === cur ? 'on' : ''}" data-i="${i}" title="${E(x.orig_name || '')}">${isImg(x.file) ? `<img src="${url(x.file)}" alt="">` : 'PDF'}${i === 0 ? '<span class="cv">cover</span>' : ''}</div>`).join('');
        f.querySelectorAll('.cover,.ml,.mr,.del').forEach((b) => (b.disabled = !im));
      }
      mainEl.onclick = (e) => { const b = e.target.closest('.nav'); if (b) { cur = (cur + (b.classList.contains('l') ? -1 : 1) + list.length) % list.length; show(); } };
      th.onclick = (e) => { const t = e.target.closest('.th'); if (t) { cur = Number(t.dataset.i); show(); } };
      const reorder = async (ids, at) => { list = await App.api(`/api/cert-images/${resource}/${row.id}/order`, { method: 'PUT', body: { ids } }); cur = at; apply(row, list); show(); };
      const move = (to) => { const ids = list.map((x) => x.id); const [x] = ids.splice(cur, 1); ids.splice(to, 0, x); return reorder(ids, to); };
      if (!ro) {
        const drop = f.querySelector('.drop'), inp = drop.querySelector('input'), prog = drop.querySelector('progress');
        const send = async (files) => {
          files = accepted(files);
          if (!row.id) { App.toast('Save the certificate row first, then add images', 'err'); return; }
          if (!files.length) { App.toast('Only images or PDF files', 'err'); return; }
          prog.classList.remove('hidden'); prog.value = 0;
          try { list = await uploadFiles(resource, row, files, (v) => (prog.value = v)); cur = list.length - 1; apply(row, list); show(); App.toast(`${files.length} file(s) uploaded`, 'ok'); }
          catch (e) { App.fail(e); } finally { prog.classList.add('hidden'); inp.value = ''; }
        };
        drop.onclick = (e) => { if (e.target !== inp) inp.click(); };
        drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
        inp.onchange = () => send(inp.files);
        drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
        drop.ondragleave = () => drop.classList.remove('over');
        drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); send(e.dataTransfer.files); };
        // dropping anywhere on the dialog works too
        f.addEventListener('dragover', (e) => e.preventDefault());
        f.addEventListener('drop', (e) => { if (!drop.contains(e.target)) { e.preventDefault(); send(e.dataTransfer.files); } });
        f.querySelector('.cover').onclick = () => cur > 0 && move(0).catch(App.fail);
        f.querySelector('.ml').onclick = () => cur > 0 && move(cur - 1).catch(App.fail);
        f.querySelector('.mr').onclick = () => cur < list.length - 1 && move(cur + 1).catch(App.fail);
        f.querySelector('.del').onclick = async () => {
          if (!list[cur] || !(await App.confirm('Delete this image?'))) return;
          try { list = await App.api(`/api/cert-images/${resource}/${row.id}/${list[cur].id}`, { method: 'DELETE' }); apply(row, list); show(); } catch (e) { App.fail(e); }
        };
      }
      show();
      const dlg = App.dialog({ title: `${typeName(row) || 'Certificate'}${row.name ? ' – ' + row.name : ''}`, body: f, width: '1040px' });
      dlg.el.addEventListener('keydown', (e) => { if (list.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.matches('input')) { cur = (cur + (e.key === 'ArrowLeft' ? -1 : 1) + list.length) % list.length; show(); } });
    }
    return p;
  }

  const panels = { spec, ship: certPanel('ship'), marine: certPanel('marine') };
  const loaded = new Set();
  App.tabs(m.querySelector('#tabs'), (n) => { Grid.active = panels[n]; if (!loaded.has(n)) { loaded.add(n); panels[n].load(); } });
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
