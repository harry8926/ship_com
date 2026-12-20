import { App } from '../core/app.js';
import { regionBounds, applyRegion } from '../maps/region.js';

export function setupRegionEditor({ map, m }) {
  const { MAP_REGION_PRESETS: PRESETS } = Constants;
  let region = regionBounds(map._regionData) ? map._regionData : null;
  const saveView = async (global) => {
    const c = map.getCenter();
    await App.api('/api/prefs/map_view' + (global ? '?global=1' : ''), {
      method: 'PUT',
      body: { lat: c.lat, lng: c.lng, zoom: map.getZoom() },
    });
    App.toast('Map view saved', 'ok');
  };
  m.querySelector('#sv').onclick = () => saveView(false).catch(App.fail);
  const g = m.querySelector('#svg');
  if (g) g.onclick = () => saveView(true).catch(App.fail);

  // region editor
  const rb = m.querySelector('#regbar');
  const fld = (k) => rb.querySelector('#r' + k);
  const r4 = (x) => Math.round(x * 10000) / 10000;
  let editing = false,
    drawing = false,
    draft = null,
    start = null;
  const readDraft = () => ({
    n: parseFloat(fld('n').value),
    s: parseFloat(fld('s').value),
    e: parseFloat(fld('e').value),
    w: parseFloat(fld('w').value),
  });
  function setDraft(r, fit) {
    if (r) ['n', 's', 'e', 'w'].forEach((k) => (fld(k).value = Number.isFinite(r[k]) ? r4(r[k]) : ''));
    const b = regionBounds(readDraft());
    if (draft) {
      draft.remove();
      draft = null;
    }
    if (b) {
      draft = L.rectangle(b, {
        color: getComputedStyle(document.documentElement).getPropertyValue('--acc').trim(),
        weight: 2,
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(map);
      if (fit) map.fitBounds(b);
    }
  }
  function startEdit() {
    editing = true;
    rb.classList.remove('hidden');
    applyRegion(map, null); // free the map while editing
    setDraft(region || {}, false);
    if (!region) fld('n').value = '';
  }
  function endEdit() {
    editing = false;
    drawing = false;
    rb.classList.add('hidden');
    if (draft) {
      draft.remove();
      draft = null;
    }
    map.dragging.enable();
    map.getContainer().classList.remove('region-drawing');
    const b = applyRegion(map, region);
    if (b) map.fitBounds(b);
  }
  m.querySelector('#reg').onclick = () => (editing ? endEdit() : startEdit());
  rb.querySelector('#rcancel').onclick = endEdit;
  rb.querySelector('#draw').onclick = () => {
    drawing = true;
    map.dragging.disable();
    map.getContainer().classList.add('region-drawing');
    App.toast('Drag on the map to draw the region');
  };
  rb.querySelector('#useView').onclick = () => {
    const b = map.getBounds();
    setDraft({ n: b.getNorth(), s: b.getSouth(), e: b.getEast(), w: b.getWest() }, false);
  };
  rb.querySelector('#preset').onchange = (e) => {
    const x = PRESETS[e.target.value];
    if (x) setDraft({ n: x[1], s: x[2], e: x[3], w: x[4] }, true);
    e.target.value = '';
  };
  ['n', 's', 'e', 'w'].forEach((k) => (fld(k).oninput = () => setDraft(null, false)));
  map.on('mousedown', (e) => {
    if (!drawing) return;
    start = e.latlng;
  });
  map.on('mousemove', (e) => {
    if (!drawing || !start) return;
    setDraft(
      {
        n: Math.max(start.lat, e.latlng.lat),
        s: Math.min(start.lat, e.latlng.lat),
        e: Math.max(start.lng, e.latlng.lng),
        w: Math.min(start.lng, e.latlng.lng),
      },
      false,
    );
  });
  map.on('mouseup', () => {
    if (!drawing || !start) return;
    drawing = false;
    start = null;
    map.dragging.enable();
    map.getContainer().classList.remove('region-drawing');
    if (draft) map.fitBounds(draft.getBounds());
  });
  const saveRegion = async (global) => {
    const r = readDraft();
    if (!regionBounds(r)) {
      App.toast('Draw a region first (north > south, east > west)', 'err');
      return;
    }
    if (r.n > 85 || r.s < -85) {
      App.toast('Latitude must be between -85 and 85', 'err');
      return;
    }
    await App.api('/api/prefs/map_region' + (global ? '?global=1' : ''), { method: 'PUT', body: r });
    region = r;
    App.toast(global ? 'Region saved for all users' : 'Region saved', 'ok');
    endEdit();
  };
  rb.querySelector('#rsave').onclick = () => saveRegion(false).catch(App.fail);
  const ra = rb.querySelector('#rsaveAll');
  if (ra) ra.onclick = () => saveRegion(true).catch(App.fail);
  rb.querySelector('#rclear').onclick = async () => {
    if (!(await App.confirm('Remove the region? The whole world map will be shown.'))) return;
    try {
      await App.api('/api/prefs/map_region', { method: 'PUT', body: {} });
      if (App.me.is_admin) await App.api('/api/prefs/map_region?global=1', { method: 'PUT', body: {} });
      region = null;
      App.toast('Region removed', 'ok');
      endEdit();
    } catch (e) {
      App.fail(e);
    }
  };
  return () => editing;
}
