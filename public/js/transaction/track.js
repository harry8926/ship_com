import { App } from '../core/app.js';
import { setupMap } from '../maps/base.js';
import { drawFleet } from '../maps/fleet.js';

const E = App.esc;

export function createTrack({ id, t }) {
  // track of this transaction on the map
  const tk = document.getElementById('tab-track');
  let tmap = null;
  async function track() {
    if (!window.L) {
      tk.innerHTML = '<p class="muted">Map library not loaded.</p>';
      return;
    }
    const [tr] = await App.api('/api/ships/tracks?transaction_id=' + id);
    const pts = tr ? tr.points : [];
    if (!tmap) {
      tk.innerHTML = `<div class="ship-map-columns grid2"><div id="tmap" class="map"></div>
        <div class="track-reports card"><div class="card-h"><h2>Reports</h2><span class="sp"></span><span class="muted">${pts.length}</span></div><div id="tlist"></div></div></div>
        <p class="muted">Positions come from Ship states between the begin and end date of this transaction. Add reports on the Ship states page.</p>`;
      tmap = await setupMap(tk.querySelector('#tmap'));
      tmap._lay = L.layerGroup().addTo(tmap);
    }
    tmap.invalidateSize();
    const last = pts[pts.length - 1];
    const drawn = drawFleet(tmap._lay, {
      tracks: tr ? [tr] : [],
      states: last ? [{ ...last, ship_id: t.ship_id, ship: t.ship_name, map_color: t.map_color }] : [],
    });
    if (drawn.length) tmap.fitBounds(drawn, { padding: [40, 40], maxZoom: 9 });
    tk.querySelector('#tlist').innerHTML =
      pts
        .slice()
        .reverse()
        .map(
          (p) => `<div class="tx-item"><span class="ic">${App.icon('nav')}</span><div><b>${E(App.fdt(p.state_time))}</b>
      <small>${E((App.STATES[p.state] || [''])[0])}${p.port ? ' · ' + E(p.port) : ''}</small><small>${p.lat}, ${p.lon}${
            p.speed_kn != null ? ' · ' + p.speed_kn + ' kn' : ''
          }</small></div></div>`,
        )
        .join('') || '<p class="muted">No positions reported during this transaction yet.</p>';
  }

  return track;
}
