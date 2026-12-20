import { App } from '../core/app.js';

export async function shipColors(m, canEdit) {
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
    color.oninput = () => {
      code.value = color.value;
    };
    save.onclick = async () => {
      const value = color.value;
      save.disabled = color.disabled = true;
      try {
        await App.api('/api/settings/ship-colors/' + ship.id, { method: 'PUT', body: { color: value } });
        ship.map_color = value;
        App.toast('Ship color saved', 'ok');
      } catch (error) {
        App.fail(error);
      } finally {
        save.disabled = color.disabled = false;
      }
    };
  }
}
