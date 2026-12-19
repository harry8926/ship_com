// Settings: settlement & business modes, subject modes, ship / marine certificate types, ship specification items, departments, normal salary by marine role.
/* global App, TablePanel, Grid, Constants */
(async () => {
  const { MODE_COLUMNS: modeCols, CERTIFICATE_TYPE_COLUMNS: certCols } = Constants;
  await App.init('settings');
  const m = document.getElementById('main');
  const afterSave = () => App.lookups(true);
  const canEdit = App.can('settings', true);
  // each tab holds one or more tables
  const TABS = [
    { key: 'modes', title: 'Settlement & business modes', icon: 'fees', help: 'Settlement and business modes are the drop-downs of the goods & cash table of a sailing transaction.',
      tables: [{ resource: 'settlement_modes', title: 'Settlement modes', columns: modeCols }, { resource: 'business_modes', title: 'Business modes', columns: modeCols }] },
    { key: 'subject', title: 'Subject modes', icon: 'chart', help: 'Subjects group income and expense (diesel, gasoline, port charges …) and connect the budget with the actual figures.',
      tables: [{ resource: 'subject_modes', title: 'Subject modes', columns: modeCols }] },
    { key: 'shipcert', title: 'Ship certificate types', icon: 'ship', help: 'The showing order is the order of certificates in lists and of the folders in zip downloads.',
      tables: [{ resource: 'cert_types', title: 'Ship certificate types', columns: certCols, params: () => ({ kind: 'ship' }), newRow: () => ({ kind: 'ship' }) }] },
    { key: 'marinecert', title: 'Marine certificate types', icon: 'certificates', help: 'The showing order is the order of certificates in lists and of the folders in zip downloads.',
      tables: [{ resource: 'cert_types', title: 'Marine certificate types', columns: certCols, params: () => ({ kind: 'marine' }), newRow: () => ({ kind: 'marine' }) }] },
    { key: 'spec', title: 'Specification items', icon: 'ship',
      help: 'The items of the ship technical specification (Certificates). The abbreviation is the key of the stored values: letters, digits, _ and -, unique. '
        + 'Renaming an abbreviation renames it in every ship; an item that still has values cannot be deleted. '
        + 'GT, NT, DWT, LOA, B, SPEED, BUILT, TYPE, OWNER, NAME_CN and AIR_DRAFT are printed on the port-entry documents: their name and unit can change, not the abbreviation.',
      tables: [{ resource: 'spec_items', title: 'Specification items', newRow: () => ({ kind: 'text' }),
        columns: [{ key: 'abbrev', title: 'Abbreviation', width: 110 }, { key: 'name', title: 'Name', width: 220 }, { key: 'unit', title: 'Unit', width: 60 },
          { key: 'kind', title: 'Type', type: 'select', options: [{ v: 'text', l: 'text' }, { v: 'number', l: 'number' }, { v: 'date', l: 'date' }], width: 100 },
          { key: 'grp', title: 'Group', width: 120 }, { key: 'sort_order', title: 'Order', type: 'int', width: 55 }, { key: 'note', title: 'Note', width: 200 }] }] },
    { key: 'dept', title: 'Departments', icon: 'employees', help: 'Departments are the drop-down of the employee profile and the employee search. A department that is still used by an employee cannot be deleted.',
      tables: [{ resource: 'departments', title: 'Departments', columns: modeCols }] },
    { key: 'ship-colors', title: 'Ship colors', icon: 'ship', help: 'Choose a marker color for each ship on the map.', tables: [] },
    { key: 'roles', title: 'Marine roles & salary', icon: 'dollar', module: 'sailing', help: 'The monthly salary is used when a marine is added to a sailing (daily salary = monthly / 30).',
      tables: [{ resource: 'marine_roles', title: 'Normal salary by marine role', module: 'sailing',
        columns: [{ key: 'name', title: 'Marine role', width: 180 }, { key: 'monthly_salary', title: 'Monthly salary', type: 'number', width: 130 },
          { key: 'sort_order', title: 'Order', type: 'int', width: 55 }, { key: 'note', title: 'Note', width: 250 }] }] },
  ].filter((t) => App.can(t.module || 'settings'));
  m.innerHTML = `<h1>Settings</h1><div class="tabs" id="tabs">${TABS.map((t) => `<button data-tab="${t.key}">${App.icon(t.icon)}${t.title}</button>`).join('')}</div>
    ${TABS.map((t) => `<div id="tab-${t.key}"><p class="settings-help muted">${t.help}</p><div class="grid2">${t.tables.map((x, i) => `<div id="t-${t.key}-${i}"></div>`).join('')}</div></div>`).join('')}`;
  const panels = {};
  for (const t of TABS) {
    panels[t.key] = t.tables.map((x, i) => {
      const p = new TablePanel({ host: `#t-${t.key}-${i}`, module: 'settings', ...x, afterSave });
      p.host.addEventListener('focusin', () => (Grid.active = p));
      p.host.addEventListener('click', () => (Grid.active = p));
      return p;
    });
  }
  const loaded = new Set();
  async function shipColors() {
    const { ships } = await App.lookups(true);
    const host = m.querySelector('#tab-ship-colors');
    const wrapper = host.querySelector('.grid2');
    wrapper.className = 'card table-scroll';
    wrapper.innerHTML = `<table class="simple ship-colors" aria-label="Ship colors">
      <thead><tr><th>Ship</th><th>IMO</th><th>Marker color</th>${canEdit ? '<th class="num">Action</th>' : ''}</tr></thead>
      <tbody></tbody></table>`;
    const body = wrapper.querySelector('tbody');
    if (!ships.length) body.innerHTML = `<tr><td class="muted" colspan="${canEdit ? 4 : 3}">No ships</td></tr>`;
    for (const ship of ships) {
      const row = body.insertRow();
      const name = App.esc(ship.name);
      row.innerHTML = `<td>${name}</td><td>${App.esc(ship.imo || '—')}</td>
        <td><label><input type="color" aria-label="Marker color for ${name}" ${canEdit ? '' : 'disabled'}><output></output></label></td>
        ${canEdit ? `<td class="num"><button class="pri" aria-label="Save color for ${name}">${App.icon('save')}Save</button></td>` : ''}`;
      const color = row.querySelector('input');
      const code = row.querySelector('output');
      color.value = ship.map_color || '#475569';
      code.value = color.value;
      if (!canEdit) continue;
      const save = row.querySelector('button');
      color.oninput = () => { code.value = color.value; };
      save.onclick = async () => {
        const value = color.value;
        save.disabled = color.disabled = true;
        try {
          await App.api('/api/settings/ship-colors/' + ship.id, { method: 'PUT', body: { color: value } });
          ship.map_color = value;
          App.toast('Ship color saved', 'ok');
        } catch (error) { App.fail(error); }
        finally { save.disabled = color.disabled = false; }
      };
    }
  }
  App.tabs(m.querySelector('#tabs'), (n) => {
    Grid.active = panels[n][0] || null;
    if (loaded.has(n)) return;
    loaded.add(n);
    if (n === 'ship-colors') shipColors().catch(App.fail);
    else panels[n].forEach((p) => p.load());
  });
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
