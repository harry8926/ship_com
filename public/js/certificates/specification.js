import { App } from '../core/app.js';
import { TablePanel } from '../grid/table-panel.js';

const E = App.esc;

export function createSpecification({ lk }) {
  const { SHIP_IDENTITY_FIELDS: IDENTITY } = Constants;
  // ship technical specification
  // show order: the order of the ships in every list, button bar, chart and map of the site
  const moveBtn = (dir) =>
    Object.assign(document.createElement('button'), {
      innerHTML: `${App.icon(dir < 0 ? 'up' : 'down')}${dir < 0 ? 'Up' : 'Down'}`,
      title: `Move the selected ship ${dir < 0 ? 'up' : 'down'} in the show order`,
      onclick: () => {
        const g = spec.grid,
          r = g.selected();
        if (!r) {
          App.toast('Select a ship first (click the row number)');
          return;
        }
        const i = g.rows.indexOf(r),
          j = i + dir;
        if (j < 0 || j >= g.rows.length) return;
        g.rows.splice(i, 1);
        g.rows.splice(j, 0, r);
        // renumber 1, 2, 3 … and mark the changed rows for saving
        g.rows.forEach((x, k) => {
          if (Number(x.sort_order) !== k + 1) {
            x.sort_order = k + 1;
            if (x._st === '') x._st = 'dirty';
          }
        });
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
    innerHTML: `${App.icon('edit')}Edit ship…`,
    title: 'Edit the whole specification of the selected ship (or double-click a row)',
    onclick: () => {
      const r = spec.grid.selected();
      if (!r) {
        App.toast('Select a ship first (click the row number)');
        return;
      }
      editShip(r);
    },
  });
  const itemsLink = Object.assign(document.createElement('a'), {
    className: 'btn',
    href: '/settings.html#spec',
    innerHTML: `${App.icon('settings')}Specification items`,
    title: 'Add, rename or reorder the items of the specification (Settings)',
  });

  const spec = new TablePanel({
    host: '#tab-spec',
    resource: 'ships',
    module: 'certificates',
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
        key: SK(it),
        title: `${it.name}${unitOf(it)}`,
        tip: `${it.abbrev}${it.grp ? ' · ' + it.grp : ''}`,
        type: gridType(it),
        width: it.kind === 'text' ? 120 : 85,
      })),
      { key: 'note', title: 'Note', width: 150 },
    ],
    // JSON → one cell per item, and back when saving
    mapRows: (rows) =>
      rows.map((r) => {
        const o = parseSpecs(r.specs);
        return { ...r, ...Object.fromEntries(items.map((it) => [SK(it), o[it.abbrev] ?? null])) };
      }),
    beforeSave: (ch) =>
      ch.rows.forEach((r) => {
        r.specs = packSpecs(r.specs, Object.fromEntries(items.map((it) => [it.abbrev, r[SK(it)]])));
        items.forEach((it) => delete r[SK(it)]);
      }),
    onDblClick: (r) => editShip(r),
  });

  // the whole specification of one ship in a dialog, grouped like Settings → Specification items
  function editShip(row) {
    if (!row.id) {
      App.toast('Save the new ship first');
      return;
    }
    if (spec.grid.isDirty()) {
      App.toast('Save or reload the table first', 'err');
      return;
    }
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
      <div class="form">${IDENTITY.map(([key, title]) => pair(E(title) + (key === 'name' ? ' *' : ''), input(key, row[key]))).join(
        '',
      )}</div>
      ${groups
        .map(
          (g) => `
        <h3>${E(g.name)}</h3>
        <div class="form">${g.items
          .map((it) =>
            pair(
              `${E(it.name)} <small class="muted">${E(it.abbrev)}</small>`,
              `${input('spec:' + it.abbrev, row[SK(it)], gridType(it) === 'text' ? 'text' : gridType(it))}${
                it.unit ? `<span class="muted">${E(it.unit)}</span>` : ''
              }`,
              it.abbrev,
            ),
          )
          .join('')}</div>`,
        )
        .join('')}
      <h3>Note</h3>
      <div class="form">${pair('Note', input('note', row.note))}</div>
      ${items.length ? '' : '<p class="muted">No specification items yet: add them in Settings → Specification items.</p>'}`;

    App.dialog({
      title: `${row.name || 'Ship'} – technical specification`,
      body: f,
      width: '880px',
      buttons: canEdit
        ? [
            { label: 'Cancel' },
            {
              label: 'Save',
              cls: 'pri',
              onClick: async () => {
                const val = (n) => f.elements[n].value.trim();
                if (!val('name')) {
                  App.toast('Ship name is required', 'err');
                  return false;
                }
                const values = Object.fromEntries(items.map((it) => [it.abbrev, val('spec:' + it.abbrev)]));
                const out = { id: row.id, sort_order: row.sort_order, note: val('note'), specs: packSpecs(row.specs, values) };
                IDENTITY.forEach(([key]) => {
                  out[key] = val(key);
                });
                await App.api('/api/r/ships', { method: 'PUT', body: { rows: [out], deleted: [] } });
                App.toast('Saved', 'ok');
                await spec.load();
                App.lookups(true);
              },
            },
          ]
        : [{ label: 'Close' }],
    });
    setTimeout(() => f.elements.name && f.elements.name.focus(), 50);
  }

  return spec;
}
