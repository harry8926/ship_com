import { App } from '../core/app.js';

export function createOilDialogs({ p, robInputs, remaining, lk }) {
  // Keep the dialog open on failure and prevent duplicate submissions.
  function rowDialog(title, body, confirm, danger = false) {
    const error = document.createElement('div');
    error.className = 'neg';
    error.setAttribute('role', 'alert');
    body.appendChild(error);
    const submit = async (dialog) => {
      if (body.reportValidity && !body.reportValidity()) return false;
      const buttons = dialog.querySelectorAll('.df button');
      buttons.forEach((b) => {
        b.disabled = true;
      });
      const blockCancel = (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      dialog.addEventListener('cancel', blockCancel, true);
      try {
        await confirm();
      } catch (e) {
        error.textContent = e.message;
        buttons.forEach((b) => {
          b.disabled = false;
        });
        dialog.removeEventListener('cancel', blockCancel, true);
        return false;
      }
    };
    App.dialog({
      title,
      body,
      width: danger ? '410px' : '620px',
      buttons: [{ label: 'Cancel' }, { label: 'Confirm', cls: danger ? 'danger' : 'pri', onClick: submit }],
    });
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
      const options = grid.options(
        columns.find((c) => c.key === 'transaction_id'),
        { ship_id: fields.ship_id.value },
      );
      sailing.replaceChildren(new Option('', ''), ...options.map((o) => new Option(o.l, o.v)));
      if (options.some((o) => String(o.v) === current)) sailing.value = current;
    };
    for (const key of robInputs) {
      fields[key].oninput = () => {
        fields.rob_end.value = remaining(Object.fromEntries(new FormData(form)));
      };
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
    rowDialog(
      'Delete oil consumption',
      body,
      async () => {
        if (row.id) await App.api('/api/r/oil_consumption', { method: 'PUT', body: { rows: [], deleted: [row.id] } });
        p.grid.rows = p.grid.rows.filter((r) => r !== row);
        p.grid.sel.delete(row._k);
        p.grid.render();
        App.toast('Oil consumption entry deleted', 'ok');
      },
      true,
    );
  }

  return { editRow, deleteRow };
}
