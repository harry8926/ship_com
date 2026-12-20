import { App } from '../core/app.js';

export function profile(row, p, cols) {
  const ro = !p.canEdit;
  const f = document.createElement('div');
  const field = (c) => {
    const v = row[c.key];
    if (c.type === 'select')
      return `<select data-k="${c.key}" ${ro ? 'disabled' : ''}><option value=""></option>${c.options
        .map((o) => `<option value="${o.v}"${String(o.v) === String(v) ? ' selected' : ''}>${App.esc(o.l)}</option>`)
        .join('')}</select>`;
    if (c.type === 'check')
      return `<input type="checkbox" data-k="${c.key}" ${Number(v) ? 'checked' : ''} ${ro ? 'disabled' : ''} class="form-checkbox">`;
    return `<input data-k="${c.key}" type="${c.type === 'date' ? 'date' : 'text'}" value="${App.esc(v ?? '')}" ${ro ? 'readonly' : ''}>`;
  };
  const fc = cols.filter((c) => c.type !== 'image');
  f.innerHTML = `<div class="photo-box"><div class="employee-photo"><img id="pimg" src="${
    row.photo ? '/uploads/' + App.esc(row.photo) : ''
  }" alt="no photo">
    ${
      ro
        ? ''
        : `<br><label class="upload-photo btn">${App.icon(
            'camera',
          )}Upload photo<input type="file" id="pfile" accept="image/*" hidden></label>
    ${row.photo ? `<br><button id="pdel" class="remove-photo danger">${App.icon('trash')}Remove photo</button>` : ''}`
    }</div>
    <div class="employee-fields form">${fc.map((c) => `<label>${c.title}</label>${field(c)}`).join('')}</div></div>`;
  const apply = () => {
    f.querySelectorAll('[data-k]').forEach((e) => {
      const c = cols.find((x) => x.key === e.dataset.k);
      let v = e.type === 'checkbox' ? (e.checked ? 1 : 0) : e.value;
      if (c.type === 'select' && v !== '' && typeof c.options[0]?.v === 'number') v = Number(v);
      if (v === '' && c.type !== undefined) v = null;
      if (String(v ?? '') !== String(row[c.key] ?? '')) p.grid.setValue(row, c.key, v);
    });
  };
  const d = App.dialog({
    title: `Profile – ${row.name || 'new employee'}`,
    body: f,
    width: '980px',
    buttons: ro
      ? [{ label: 'Close' }]
      : [
          { label: 'Cancel' },
          { label: 'Apply', onClick: apply },
          {
            label: 'Save',
            cls: 'pri',
            onClick: async () => {
              apply();
              return p.save();
            },
          },
        ],
  });
  const fileIn = f.querySelector('#pfile');
  if (fileIn)
    fileIn.onchange = async () => {
      if (!row.id) {
        App.toast('Save the new employee first, then upload the photo', 'err');
        fileIn.value = '';
        return;
      }
      const fd = new FormData();
      fd.append('photo', fileIn.files[0]);
      try {
        const r = await App.api(`/api/photo/employees/${row.id}`, { method: 'POST', body: fd });
        row.photo = r.photo;
        f.querySelector('#pimg').src = '/uploads/' + r.photo;
        p.grid.updateCell(row, 'photo');
        App.toast('Photo uploaded', 'ok');
      } catch (e) {
        App.fail(e);
      }
    };
  const del = f.querySelector('#pdel');
  if (del)
    del.onclick = async () => {
      if (!(await App.confirm('Remove the photo?'))) return;
      await App.api(`/api/photo/employees/${row.id}`, { method: 'DELETE' }).catch(App.fail);
      row.photo = null;
      f.querySelector('#pimg').removeAttribute('src');
      p.grid.updateCell(row, 'photo');
      del.remove();
    };
  return d;
}
