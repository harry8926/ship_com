import { App } from '../core/app.js';
import { StateLog } from './state-log.js';
import { setupMap } from '../maps/base.js';
import { drawFleet, markerSelect } from '../maps/fleet.js';
import { setupRegionEditor } from './region-editor.js';

// Ship states: map of current positions (viewport and ship icon style are saved), state log.
const STATES = App.STATES;
async function start() {
  const { MAP_REGION_PRESETS: PRESETS } = Constants;
  await App.init('ships');
  const lk = await App.lookups();
  const E = App.esc;
  const m = document.getElementById('main');
  m.innerHTML = `<div class="bar"><h1 class="page-bar-title">Ship states</h1><span class="sp"></span>
    <button id="sv">${App.icon('save')}Save map view</button>${App.me.is_admin ? '<button id="svg">Save view for all users</button>' : ''}
    <label class="tracking-option muted">Ship icon <span id="mkSel"></span></label>
    <label class="tracking-option muted"><input type="checkbox" id="trk" checked> Show tracks of current transactions</label>
    <button id="fit">${App.icon('nav')}Fit all ships</button><button id="reg" class="pri">${App.icon('map')}Edit region</button></div>
    <div class="card bar hidden" id="regbar">
      <b>Map region</b><span class="muted">Draw a rectangle, pick a sea, or type the limits. The map then shows this region only.</span><span class="sp"></span>
      <button id="draw" class="pri">${App.icon('edit')}Draw rectangle</button><button id="useView">Use current view</button>
      <label>Sea <select id="preset"><option value="">choose…</option>${PRESETS.map((x, i) => `<option value="${i}">${x[0]}</option>`).join(
        '',
      )}</select></label>
      <label>North <input id="rn" type="number" step="0.1" class="region-latitude"></label><label>South <input id="rs" type="number" step="0.1" class="region-latitude"></label>
      <label>West <input id="rw" type="number" step="0.1" class="region-longitude"></label><label>East <input id="re" type="number" step="0.1" class="region-longitude"></label>
      <button id="rsave" class="pri">Save region</button>${App.me.is_admin ? '<button id="rsaveAll">Save for all users</button>' : ''}
      <button id="rclear" class="danger">Remove region</button><button id="rcancel">Cancel</button></div>
    <div class="ship-map-columns grid2"><div id="map"></div><div class="card" id="cur"></div></div>
    <section id="state-log" aria-label="Ship state log"></section>`;
  const map = await setupMap('map');
  const isEditing = setupRegionEditor({ map, m });
  const layer = L.layerGroup().addTo(map);
  let latest = [],
    tracks = [],
    drawn = [];
  const showTracks = () => m.querySelector('#trk').checked;
  function redraw() {
    drawn = drawFleet(layer, { states: latest, tracks }, { showTracks: showTracks() });
  }
  async function showLatest() {
    [latest, tracks] = await Promise.all([App.api('/api/ships/latest'), App.api('/api/ships/tracks')]);
    redraw();
    m.querySelector('#cur').innerHTML = `<div class="card-h"><h2>Fleet now</h2><span class="sp"></span>
      <label class="tracking-option muted"><input type="checkbox" id="trk2" ${showTracks() ? 'checked' : ''}> tracks</label></div>
      ${latest
        .map((s) => {
          const t = tracks.find((x) => x.ship_id === s.ship_id);
          return `<div class="clickable tx-item" data-ship="${s.ship_id}">
        <span class="ic">${App.icon('ship')}</span><div><b>${E(s.ship)}</b><small>${
            t
              ? `${E(t.tx.sailing_no)} · ${E(t.tx.origin || '?')} → ${E(t.tx.destination || '?')} · ${t.points.length} reports`
              : 'no current transaction'
          }</small>
        <small>${s.state_time ? E(App.fdt(s.state_time)) : 'no report'}${s.port ? ' · ' + E(s.port) : ''}${
            s.speed_kn != null ? ' · ' + s.speed_kn + ' kn' : ''
          }</small></div>
        <div class="amt">${s.state ? `<span class="badge ${s.state}">${STATES[s.state][0]}</span>` : ''}</div></div>`;
        })
        .join('')}`;
    m.querySelector('#trk2').onchange = (e) => {
      m.querySelector('#trk').checked = e.target.checked;
      redraw();
    };
  }
  // click a ship in the list: zoom to its track and current position
  m.querySelector('#cur').addEventListener('click', (e) => {
    const it = e.target.closest('[data-ship]');
    if (!it) return;
    const id = Number(it.dataset.ship),
      s = latest.find((x) => x.ship_id === id),
      t = tracks.find((x) => x.ship_id === id);
    const pts = [...(t && showTracks() ? t.points.map((p) => [p.lat, p.lon]) : []), ...(s && s.lat != null ? [[s.lat, s.lon]] : [])];
    if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 9 });
    else App.toast('No position reported for this ship');
  });
  // marker style: ship shape, map pin or direction arrow (kept per browser, used by every map)
  m.querySelector('#mkSel').appendChild(markerSelect(() => redraw()));
  m.querySelector('#trk').onchange = () => {
    redraw();
    const c = m.querySelector('#trk2');
    if (c) c.checked = showTracks();
  };
  window.addEventListener('themechange', redraw);
  m.querySelector('#fit').onclick = () => {
    if (drawn.length) map.fitBounds(drawn, { padding: [40, 40], maxZoom: 9 });
  };

  const p = new StateLog(m.querySelector('#state-log'), lk, () => latest, () => showLatest().catch(App.fail));
  map.on('click', (e) => {
    if (isEditing()) return;
    const r = p.grid.selected();
    if (!r || !p.canEdit) return;
    p.grid.setValue(r, 'lat', Math.round(e.latlng.lat * 1e5) / 1e5);
    p.grid.setValue(r, 'lon', Math.round(e.latlng.wrap().lng * 1e5) / 1e5);
    App.toast('Position set – click Save to store it');
  });
  showLatest().catch(App.fail);
  p.load();
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
