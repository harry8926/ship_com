// Ship states: map of current positions (viewport and ship icon style are saved), state log.
/* global App, TablePanel, L */
const STATES = App.STATES;
(async () => {
  await App.init('ships');
  const lk = await App.lookups();
  const E = App.esc;
  const m = document.getElementById('main');
  const PRESETS = [
    ['Bohai Sea', 41.2, 37, 122.6, 117.5], ['Yellow Sea', 41, 33, 127, 119], ['East China Sea', 34, 24, 131, 117],
    ['Sea of Japan', 52, 33, 142, 127], ['South China Sea', 24, 0, 122, 99], ['East Asia coast', 46, 18, 145, 105],
  ];
  m.innerHTML = `<div class="bar"><h1 style="margin:0">Ship states</h1><span class="sp"></span>
    <button id="sv">${App.icon('save')}Save map view</button>${App.me.is_admin ? '<button id="svg">Save view for all users</button>' : ''}
    <label class="muted" style="display:inline-flex;gap:6px;align-items:center">Ship icon <span id="mkSel"></span></label>
    <label class="muted" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="trk" checked> Show tracks of current transactions</label>
    <button id="fit">${App.icon('nav')}Fit all ships</button><button id="reg" class="pri">${App.icon('map')}Edit region</button></div>
    <div class="card bar hidden" id="regbar">
      <b>Map region</b><span class="muted">Draw a rectangle, pick a sea, or type the limits. The map then shows this region only.</span><span class="sp"></span>
      <button id="draw" class="pri">${App.icon('edit')}Draw rectangle</button><button id="useView">Use current view</button>
      <label>Sea <select id="preset"><option value="">choose…</option>${PRESETS.map((x, i) => `<option value="${i}">${x[0]}</option>`).join('')}</select></label>
      <label>North <input id="rn" type="number" step="0.1" style="width:80px"></label><label>South <input id="rs" type="number" step="0.1" style="width:80px"></label>
      <label>West <input id="rw" type="number" step="0.1" style="width:85px"></label><label>East <input id="re" type="number" step="0.1" style="width:85px"></label>
      <button id="rsave" class="pri">Save region</button>${App.me.is_admin ? '<button id="rsaveAll">Save for all users</button>' : ''}
      <button id="rclear" class="danger">Remove region</button><button id="rcancel">Cancel</button></div>
    <div class="grid2" style="grid-template-columns:2fr 1fr"><div id="map"></div><div class="card" id="cur" style="overflow:auto;max-height:460px"></div></div>
    <div class="card bar" id="fb" style="margin-top:12px"><label>Ship <select data-f="ship_id"><option value="">all</option>${lk.ships.map((s) => `<option value="${s.id}">${E(s.name)}</option>`).join('')}</select></label>
      <label>From <input type="date" data-f="from"></label><label>To <input type="date" data-f="to"></label>
      <span class="muted">Tip: select a row, then click the map to set its position.</span></div><div id="t"></div>`;
  const map = await App.setupMap('map');
  let region = App.regionBounds(map._regionData) ? map._regionData : null;
  const saveView = async (global) => {
    const c = map.getCenter();
    await App.api('/api/prefs/map_view' + (global ? '?global=1' : ''), { method: 'PUT', body: { lat: c.lat, lng: c.lng, zoom: map.getZoom() } });
    App.toast('Map view saved', 'ok');
  };
  m.querySelector('#sv').onclick = () => saveView(false).catch(App.fail);
  const g = m.querySelector('#svg'); if (g) g.onclick = () => saveView(true).catch(App.fail);

  // ---------------- region editor
  const rb = m.querySelector('#regbar');
  const fld = (k) => rb.querySelector('#r' + k);
  const r4 = (x) => Math.round(x * 10000) / 10000;
  let editing = false, drawing = false, draft = null, start = null;
  const readDraft = () => ({ n: parseFloat(fld('n').value), s: parseFloat(fld('s').value), e: parseFloat(fld('e').value), w: parseFloat(fld('w').value) });
  function setDraft(r, fit) {
    if (r) ['n', 's', 'e', 'w'].forEach((k) => (fld(k).value = Number.isFinite(r[k]) ? r4(r[k]) : ''));
    const b = App.regionBounds(readDraft());
    if (draft) { draft.remove(); draft = null; }
    if (b) {
      draft = L.rectangle(b, { color: getComputedStyle(document.documentElement).getPropertyValue('--acc').trim(), weight: 2, fillOpacity: 0.08, interactive: false }).addTo(map);
      if (fit) map.fitBounds(b);
    }
  }
  function startEdit() {
    editing = true;
    rb.classList.remove('hidden');
    App.applyRegion(map, null); // free the map while editing
    setDraft(region || {}, false);
    if (!region) fld('n').value = '';
  }
  function endEdit() {
    editing = false; drawing = false;
    rb.classList.add('hidden');
    if (draft) { draft.remove(); draft = null; }
    map.dragging.enable(); map.getContainer().style.cursor = '';
    const b = App.applyRegion(map, region);
    if (b) map.fitBounds(b);
  }
  m.querySelector('#reg').onclick = () => (editing ? endEdit() : startEdit());
  rb.querySelector('#rcancel').onclick = endEdit;
  rb.querySelector('#draw').onclick = () => { drawing = true; map.dragging.disable(); map.getContainer().style.cursor = 'crosshair'; App.toast('Drag on the map to draw the region'); };
  rb.querySelector('#useView').onclick = () => { const b = map.getBounds(); setDraft({ n: b.getNorth(), s: b.getSouth(), e: b.getEast(), w: b.getWest() }, false); };
  rb.querySelector('#preset').onchange = (e) => { const x = PRESETS[e.target.value]; if (x) setDraft({ n: x[1], s: x[2], e: x[3], w: x[4] }, true); e.target.value = ''; };
  ['n', 's', 'e', 'w'].forEach((k) => (fld(k).oninput = () => setDraft(null, false)));
  map.on('mousedown', (e) => { if (!drawing) return; start = e.latlng; });
  map.on('mousemove', (e) => {
    if (!drawing || !start) return;
    setDraft({ n: Math.max(start.lat, e.latlng.lat), s: Math.min(start.lat, e.latlng.lat), e: Math.max(start.lng, e.latlng.lng), w: Math.min(start.lng, e.latlng.lng) }, false);
  });
  map.on('mouseup', () => {
    if (!drawing || !start) return;
    drawing = false; start = null; map.dragging.enable(); map.getContainer().style.cursor = '';
    if (draft) map.fitBounds(draft.getBounds());
  });
  const saveRegion = async (global) => {
    const r = readDraft();
    if (!App.regionBounds(r)) { App.toast('Draw a region first (north > south, east > west)', 'err'); return; }
    if (r.n > 85 || r.s < -85) { App.toast('Latitude must be between -85 and 85', 'err'); return; }
    await App.api('/api/prefs/map_region' + (global ? '?global=1' : ''), { method: 'PUT', body: r });
    region = r;
    App.toast(global ? 'Region saved for all users' : 'Region saved', 'ok');
    endEdit();
  };
  rb.querySelector('#rsave').onclick = () => saveRegion(false).catch(App.fail);
  const ra = rb.querySelector('#rsaveAll'); if (ra) ra.onclick = () => saveRegion(true).catch(App.fail);
  rb.querySelector('#rclear').onclick = async () => {
    if (!(await App.confirm('Remove the region? The whole world map will be shown.'))) return;
    try {
      await App.api('/api/prefs/map_region', { method: 'PUT', body: {} });
      if (App.me.is_admin) await App.api('/api/prefs/map_region?global=1', { method: 'PUT', body: {} });
      region = null; App.toast('Region removed', 'ok'); endEdit(); } catch (e) { App.fail(e); }
  };
  const layer = L.layerGroup().addTo(map);
  let latest = [], tracks = [], drawn = [];
  const showTracks = () => m.querySelector('#trk').checked;
  function redraw() { drawn = App.drawFleet(layer, { states: latest, tracks }, { showTracks: showTracks() }); }
  async function showLatest() {
    [latest, tracks] = await Promise.all([App.api('/api/ships/latest'), App.api('/api/ships/tracks')]);
    redraw();
    m.querySelector('#cur').innerHTML = `<div class="card-h"><h2>Fleet now</h2><span class="sp"></span>
      <label class="muted" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="trk2" ${showTracks() ? 'checked' : ''}> tracks</label></div>
      ${latest.map((s) => { const t = tracks.find((x) => x.ship_id === s.ship_id); return `<div class="tx-item" data-ship="${s.ship_id}" style="cursor:pointer">
        <span class="ic">${App.icon('ship')}</span><div><b>${E(s.ship)}</b><small>${t ? `${E(t.tx.sailing_no)} · ${E(t.tx.origin || '?')} → ${E(t.tx.destination || '?')} · ${t.points.length} reports` : 'no current transaction'}</small>
        <small>${s.state_time ? E(App.fdt(s.state_time)) : 'no report'}${s.port ? ' · ' + E(s.port) : ''}${s.speed_kn != null ? ' · ' + s.speed_kn + ' kn' : ''}</small></div>
        <div class="amt">${s.state ? `<span class="badge ${s.state}">${STATES[s.state][0]}</span>` : ''}</div></div>`; }).join('')}`;
    m.querySelector('#trk2').onchange = (e) => { m.querySelector('#trk').checked = e.target.checked; redraw(); };
  }
  // click a ship in the list: zoom to its track and current position
  m.querySelector('#cur').addEventListener('click', (e) => {
    const it = e.target.closest('[data-ship]'); if (!it) return;
    const id = Number(it.dataset.ship), s = latest.find((x) => x.ship_id === id), t = tracks.find((x) => x.ship_id === id);
    const pts = [...(t && showTracks() ? t.points.map((p) => [p.lat, p.lon]) : []), ...(s && s.lat != null ? [[s.lat, s.lon]] : [])];
    if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 9 }); else App.toast('No position reported for this ship');
  });
  // marker style: ship shape, map pin or direction arrow (kept per browser, used by every map)
  m.querySelector('#mkSel').appendChild(App.markerSelect(() => redraw()));
  m.querySelector('#trk').onchange = () => { redraw(); const c = m.querySelector('#trk2'); if (c) c.checked = showTracks(); };
  window.addEventListener('themechange', redraw);
  m.querySelector('#fit').onclick = () => { if (drawn.length) map.fitBounds(drawn, { padding: [40, 40], maxZoom: 9 }); };

  const fb = m.querySelector('#fb');
  const fv = () => Object.fromEntries([...fb.querySelectorAll('[data-f]')].map((e) => [e.dataset.f, e.value]));
  const now = () => { const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16).replace('T', ' '); };
  const p = new TablePanel({
    host: '#t', resource: 'ship_states', module: 'ships', params: fv,
    afterSave: () => showLatest().catch(App.fail),
    newRow: () => {
      const f = fv(); const ship = f.ship_id ? Number(f.ship_id) : null;
      const last = latest.find((s) => s.ship_id === ship) || {};
      return { ship_id: ship, state_time: now(), state: last.state || 'landing', lat: last.lat ?? null, lon: last.lon ?? null, port: last.port || null };
    },
    columns: [
      { key: 'ship_id', title: 'Ship', type: 'select', options: App.opts(lk.ships), width: 110 },
      { key: 'state_time', title: 'Time', type: 'datetime' },
      { key: 'state', title: 'State', type: 'select', options: Object.entries(STATES).map(([v, [l]]) => ({ v, l })), width: 140 },
      { key: 'lat', title: 'Latitude', type: 'number', decimals: 5, width: 90 }, { key: 'lon', title: 'Longitude', type: 'number', decimals: 5, width: 90 },
      { key: 'speed_kn', title: 'Speed (kn)', type: 'number', width: 70 }, { key: 'course', title: 'Course (°)', type: 'number', width: 70 },
      { key: 'port', title: 'Port / target', width: 130 }, { key: 'note', title: 'Note', width: 180 },
    ],
  });
  map.on('click', (e) => {
    if (editing) return;
    const r = p.grid.selected();
    if (!r || !p.canEdit) return;
    p.grid.setValue(r, 'lat', Math.round(e.latlng.lat * 1e5) / 1e5);
    p.grid.setValue(r, 'lon', Math.round(e.latlng.wrap().lng * 1e5) / 1e5);
    App.toast('Position set – click Save to store it');
  });
  fb.addEventListener('change', () => p.load(true));
  showLatest().catch(App.fail);
  p.load();
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
