// Oil consumption log per ship: ROB, received, consumed, running hours, distance.
/* global App, Util, TablePanel */
(async () => {
  await App.init('oil');
  const lk = await App.lookups();
  const E = App.esc;
  const m = document.getElementById('main');
  m.innerHTML = `<h1>Oil consumption</h1><div class="card bar" id="fb">
    <label>Ship <select data-f="ship_id"><option value="">all</option>${lk.ships.map((s) => `<option value="${s.id}">${E(s.name)}</option>`).join('')}</select></label>
    <label>Sailing transaction <select data-f="transaction_id"><option value="">all</option></select></label>
    <label>Oil type <input data-f="oil_type" size="10"></label>
    <label>From <input type="date" data-f="from"></label><label>To <input type="date" data-f="to"></label></div><div id="t"></div>
    <p class="muted">ROB = remaining on board. ROB end = ROB start + received − consumed (calculated automatically). A new row takes the ROB end of the previous row as ROB start.</p>`;
  const fb = m.querySelector('#fb');
  const txSel = fb.querySelector('[data-f=transaction_id]');
  const txLabel = (x) => `${(lk.ships.find((s) => s.id === x.ship_id) || {}).name || ''} · ${x.sailing_no}`;
  const fillTx = () => {
    const s = Number(fb.querySelector('[data-f=ship_id]').value);
    txSel.innerHTML = '<option value="">all</option>' + lk.transactions.filter((x) => !s || x.ship_id === s).map((x) => `<option value="${x.id}">${E(txLabel(x))}</option>`).join('');
  };
  fillTx();
  const fv = () => Object.fromEntries([...fb.querySelectorAll('[data-f]')].map((e) => [e.dataset.f, e.value]));
  const { numberOrZero, roundTo } = Util;
  const canEdit = App.can('oil', true);
  const robInputs = ['rob_start', 'received', 'consumed'];
  const remaining = (row) => roundTo(numberOrZero(row.rob_start) + numberOrZero(row.received) - numberOrZero(row.consumed), 3);
  const p = new TablePanel({
    host: '#t', resource: 'oil_consumption', module: 'oil', params: fv, export: ['xlsx', 'docx'],
    columns: [
      { key: 'ship_id', title: 'Ship', type: 'select', options: App.opts(lk.ships), width: 100 },
      { key: 'transaction_id', title: 'Sailing no.', type: 'select', width: 130,
        options: (r) => lk.transactions.filter((x) => !r || !r.ship_id || x.ship_id === Number(r.ship_id)).map((x) => ({ v: x.id, l: txLabel(x) })) },
      { key: 'log_date', title: 'Date', type: 'date' }, { key: 'oil_type', title: 'Oil type', width: 90 },
      { key: 'rob_start', title: 'ROB start (t)', type: 'number', decimals: 3, width: 95 }, { key: 'received', title: 'Received (t)', type: 'number', decimals: 3, sum: true, width: 95 },
      { key: 'consumed', title: 'Consumed (t)', type: 'number', decimals: 3, sum: true, width: 95 }, { key: 'rob_end', title: 'ROB end (t)', type: 'number', decimals: 3, width: 95 },
      { key: 'running_hours', title: 'Running hours', type: 'number', sum: true, width: 90 }, { key: 'distance_nm', title: 'Distance (nm)', type: 'number', sum: true, width: 90 },
      { key: 'note', title: 'Note', width: 180 },
      ...(canEdit ? [{ key: '_more', title: 'More', type: 'readonly', width: 64,
        render: () => '<button class="oil-more" aria-label="More" title="More" aria-controls="oil-actions" aria-expanded="false">•••</button>' }] : []),
    ],
    newRow: () => {
      const f = fv(), rows = p.grid.rows;
      const ship = f.ship_id ? Number(f.ship_id) : rows[rows.length - 1]?.ship_id ?? null;
      const prev = [...rows].reverse().find((r) => r.ship_id === ship) || {};
      return { ship_id: ship, transaction_id: f.transaction_id ? Number(f.transaction_id) : prev.transaction_id ?? null, log_date: App.today(),
        oil_type: prev.oil_type || 'Diesel', rob_start: prev.rob_end ?? null };
    },
    onChange: (row, key) => {
      if (row && robInputs.includes(key)) p.grid.setValue(row, 'rob_end', remaining(row));
    },
  });
  if (canEdit) setupActions(p.grid);

  function setupActions(grid) {
    const menu = document.createElement('div');
    menu.className = 'oil-menu hidden';
    menu.id = 'oil-actions';
    menu.innerHTML = `<button data-action="edit">${App.icon('edit')}Edit</button>
      <button data-action="delete" class="danger">${App.icon('trash')}Delete</button>`;
    document.body.appendChild(menu);
    let trigger, anchor;
    function close() {
      trigger?.setAttribute('aria-expanded', 'false');
      trigger = null;
      menu.classList.add('hidden');
    }
    grid.table.addEventListener('click', (event) => {
      const button = event.target.closest('.oil-more');
      if (!button) return;
      if (trigger === button) { close(); return; }
      close();
      trigger = button;
      button.setAttribute('aria-expanded', 'true');
      menu.classList.remove('hidden');
      const rect = button.getBoundingClientRect();
      anchor = rect;
      menu.style.left = Math.max(4, rect.right - menu.offsetWidth) + 'px';
      menu.style.top = (rect.bottom + menu.offsetHeight + 8 < innerHeight
        ? rect.bottom + 4 : Math.max(4, rect.top - menu.offsetHeight - 4)) + 'px';
      menu.querySelector('button').focus({ preventScroll: true });
    });
    menu.onclick = (event) => {
      const action = event.target.closest('button')?.dataset.action;
      if (!action || !trigger) return;
      const row = grid.rowOf(trigger);
      trigger.focus({ preventScroll: true });
      close();
      if (!row) return;
      if (action === 'edit') editRow(row);
      else deleteRow(row);
    };
    document.addEventListener('click', (e) => {
      if (trigger && !trigger.contains(e.target) && !menu.contains(e.target)) close();
    });
    document.addEventListener('keydown', (e) => {
      if (trigger && e.key === 'Escape') { trigger.focus({ preventScroll: true }); close(); }
    });
    menu.addEventListener('focusout', (e) => {
      if (e.relatedTarget && e.relatedTarget !== trigger && !menu.contains(e.relatedTarget)) close();
    });
    window.addEventListener('resize', close);
    window.addEventListener('scroll', () => {
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      if (rect.top !== anchor.top || rect.left !== anchor.left) close();
    }, true);
  }

  // Keep the dialog open on failure and prevent duplicate submissions.
  function rowDialog(title, body, confirm, danger = false) {
    const error = document.createElement('div');
    error.className = 'neg';
    error.setAttribute('role', 'alert');
    body.appendChild(error);
    const submit = async (dialog) => {
      if (body.reportValidity && !body.reportValidity()) return false;
      const buttons = dialog.querySelectorAll('.df button');
      buttons.forEach((b) => { b.disabled = true; });
      const blockCancel = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
      dialog.addEventListener('cancel', blockCancel, true);
      try {
        await confirm();
      } catch (e) {
        error.textContent = e.message;
        buttons.forEach((b) => { b.disabled = false; });
        dialog.removeEventListener('cancel', blockCancel, true);
        return false;
      }
    };
    App.dialog({ title, body, width: danger ? '410px' : '620px', buttons: [
      { label: 'Cancel' }, { label: 'Confirm', cls: danger ? 'danger' : 'pri', onClick: submit },
    ] });
  }

  function editRow(row) {
    const grid = p.grid;
    const form = document.createElement('form');
    form.className = 'oil-edit';
    form.onsubmit = (e) => e.preventDefault();
    const columns = grid.columns.filter((c) => grid.editable(c));
    for (const c of columns) {
      const label = document.createElement('label');
      label.textContent = c.title;
      label.insertAdjacentHTML('beforeend', c.type === 'number' ? '<input type="number">' : grid.cellHtml(c, row));
      const field = label.lastElementChild;
      field.name = c.key;
      if (c.type === 'number') {
        field.step = c.decimals === 3 ? '0.001' : '0.01';
        field.value = grid.numRaw(row[c.key]);
      }
      form.appendChild(label);
    }
    const fields = form.elements;
    fields.ship_id.required = true;
    fields.oil_type.maxLength = 50;
    fields.note.maxLength = 255;
    fields.ship_id.onchange = () => {
      const sailing = fields.transaction_id;
      const current = sailing.value;
      const options = grid.options(columns.find((c) => c.key === 'transaction_id'), { ship_id: fields.ship_id.value });
      sailing.replaceChildren(new Option('', ''), ...options.map((o) => new Option(o.l, o.v)));
      if (options.some((o) => String(o.v) === current)) sailing.value = current;
    };
    for (const key of robInputs) {
      fields[key].oninput = () => { fields.rob_end.value = remaining(Object.fromEntries(new FormData(form))); };
    }
    rowDialog('Edit oil consumption', form, async () => {
      const data = {};
      for (const c of columns) {
        const value = fields[c.key].value.trim();
        data[c.key] = !value ? null : ['select', 'number'].includes(c.type) ? Number(value) : value;
      }
      if (row.id) data.id = row.id;
      const result = await App.api('/api/r/oil_consumption', { method: 'PUT', body: { rows: [data], deleted: [] } });
      Object.assign(row, data, { id: result.ids[0], _st: '' });
      grid.render();
      if (!grid.isDirty()) await p.load();
      App.toast('Oil consumption saved', 'ok');
    });
  }

  function deleteRow(row) {
    const body = document.createElement('div');
    const ship = lk.ships.find((s) => s.id === row.ship_id);
    const detail = [ship?.name, App.fd(row.log_date), row.oil_type].filter(Boolean).join(' · ');
    body.textContent = `Delete this oil consumption entry${detail ? ' (' + detail + ')' : ''}?`;
    rowDialog('Delete oil consumption', body, async () => {
      if (row.id) await App.api('/api/r/oil_consumption', { method: 'PUT', body: { rows: [], deleted: [row.id] } });
      p.grid.rows = p.grid.rows.filter((r) => r !== row);
      p.grid.sel.delete(row._k);
      p.grid.render();
      App.toast('Oil consumption entry deleted', 'ok');
    }, true);
  }

  fb.addEventListener('change', (e) => { if (e.target.dataset.f === 'ship_id') fillTx(); p.load(true); });
  p.load();
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
