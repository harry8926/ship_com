import { toast, api } from '../core/api.js';
import { Util } from '../core/util.js';
import { cssVar } from './fleet.js';
import { applyRegion } from './region.js';

const esc = Util.escapeHtml;
// offline base map: land and coastline from coordinates
// Natural Earth (public domain): world at 1:50m, Asia / West Pacific at 1:10m, ports. Loaded once per page.
let geoData = null;
const flip = (ring) => ring.map((p) => [p[1], p[0]]);
function loadGeo() {
  if (!geoData) {
    const get = (f) =>
      fetch('/geo/' + f, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('map data ' + f))));
    geoData = Promise.all([get('world.json'), get('asia.json'), get('ports.json')]).then(([w, a, p]) => ({
      world: w.map((r) => [flip(r)]),
      asiaFill: a.fill.map((r) => [flip(r)]),
      asiaCoast: a.coast.map(flip),
      ports: p,
    }));
    geoData.catch(() => {
      geoData = null;
    });
  }
  return geoData;
}
const mapColors = () => ({
  sea: cssVar('--map-sea') || '#dbe9f6',
  land: cssVar('--map-land') || '#f4f1ea',
  coast: cssVar('--map-coast') || '#7d98b8',
  grid: cssVar('--map-grid') || 'rgba(60,90,130,.35)',
  text: cssVar('--map-text') || '#4a5d78',
});
const fmtDeg = (v, pos, neg) => {
  const a = Math.abs(v),
    d = Math.floor(a),
    m = (a - d) * 60;
  return `${d}°${m.toFixed(1).padStart(4, '0')}′${v >= 0 ? pos : neg}`;
};

function offlineBase(map) {
  const renderer = L.canvas({ padding: 0.5 });
  const group = L.layerGroup();
  const c = mapColors();
  const world = L.polygon([], {
    renderer,
    interactive: false,
    stroke: true,
    color: c.coast,
    weight: 0.8,
    fillColor: c.land,
    fillOpacity: 1,
  });
  const asiaFill = L.polygon([], { renderer, interactive: false, stroke: false, fillColor: c.land, fillOpacity: 1 });
  const asiaCoast = L.polyline([], { renderer, interactive: false, color: c.coast, weight: 1.1 });
  group.addLayer(world);
  loadGeo()
    .then((g) => {
      world.setLatLngs(g.world);
      asiaFill.setLatLngs(g.asiaFill);
      asiaCoast.setLatLngs(g.asiaCoast);
      detail();
    })
    .catch(() => toast('Offline map data could not be loaded', 'err'));
  // the detailed Asian coastline from zoom 4 on
  const detail = () => {
    if (!map.hasLayer(group)) return;
    const on = map.getZoom() >= 4;
    [asiaFill, asiaCoast].forEach((l) => (on ? group.addLayer(l) : group.removeLayer(l)));
  };
  map.on('zoomend', detail);
  group.on('add', () => {
    map.getContainer().classList.add('offline-map');
    detail();
  });
  group.on('remove', () => map.getContainer().classList.remove('offline-map'));
  group.restyle = () => {
    const k = mapColors();
    world.setStyle({ color: k.coast, fillColor: k.land });
    asiaFill.setStyle({ fillColor: k.land });
    asiaCoast.setStyle({ color: k.coast });
  };
  return group;
}

// latitude / longitude grid with degree labels at the left and bottom edge
function graticule(map) {
  const group = L.layerGroup();
  const steps = Constants.MAP_GRID_STEPS;
  const draw = () => {
    if (!map.hasLayer(group)) return;
    group.clearLayers();
    const c = mapColors(),
      z = map.getZoom(),
      st = steps[Math.min(Math.max(z, 0), steps.length - 1)];
    const b = map.getBounds(),
      w = Math.max(b.getWest(), -540),
      e = Math.min(b.getEast(), 540),
      s = Math.max(b.getSouth(), -85),
      n = Math.min(b.getNorth(), 85);
    const style = { color: c.grid, weight: 1, interactive: false };
    const dec = st < 1 ? (st < 0.1 ? 2 : 1) : 0;
    const lab = (txt, ll, cls) =>
      L.marker(ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'grat-lbl ' + cls, html: txt, iconSize: null }) });
    for (let la = Math.ceil(s / st) * st; la <= n; la += st) {
      group.addLayer(
        L.polyline(
          [
            [la, w],
            [la, e],
          ],
          style,
        ),
      );
      const p = map.containerPointToLatLng([4, map.latLngToContainerPoint([la, w]).y]);
      group.addLayer(lab(`${Math.abs(la).toFixed(dec)}°${la > 0 ? 'N' : la < 0 ? 'S' : ''}`, [la, p.lng], 'lat'));
    }
    const ybot = map.getSize().y - 4;
    for (let lo = Math.ceil(w / st) * st; lo <= e; lo += st) {
      group.addLayer(
        L.polyline(
          [
            [s, lo],
            [n, lo],
          ],
          style,
        ),
      );
      const p = map.containerPointToLatLng([map.latLngToContainerPoint([s, lo]).x, ybot]);
      const x = ((lo + 540) % 360) - 180;
      group.addLayer(lab(`${Math.abs(x).toFixed(dec)}°${x > 0 ? 'E' : x < 0 ? 'W' : ''}`, [p.lat, lo], 'lon'));
    }
  };
  map.on('moveend zoomend resize', draw);
  group.on('add', () => setTimeout(draw));
  group.redraw = draw;
  return group;
}

// ports: dots from zoom 5, names from zoom 6
function portsLayer(map) {
  const group = L.layerGroup();
  let made = false;
  const update = () => {
    if (!map.hasLayer(group)) return;
    const z = map.getZoom();
    group.eachLayer((l) => {
      const show = z >= 5;
      l.setStyle({ opacity: show ? 1 : 0, fillOpacity: show ? 1 : 0 });
      if (l.getTooltip()) {
        if (z >= 6) l.openTooltip();
        else l.closeTooltip();
      }
    });
  };
  group.on('add', () => {
    if (made) return update();
    loadGeo()
      .then((g) => {
        made = true;
        g.ports.forEach(([lon, lat, name]) =>
          L.circleMarker([lat, lon], { radius: 3, weight: 1, color: '#fff', fillColor: '#5b6b82', fillOpacity: 1, interactive: false })
            .bindTooltip(esc(name), { permanent: true, direction: 'top', offset: [0, -3], opacity: 1, className: 'port-lbl' })
            .addTo(group),
        );
        update();
      })
      .catch(() => {});
  });
  map.on('zoomend', update);
  return group;
}

async function setupMap(el, opts = {}) {
  const map = L.map(el, { worldCopyJump: false, preferCanvas: true, ...opts });
  const offline = offlineBase(map),
    grid = graticule(map),
    ports = portsLayer(map);
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' });
  const bases = { 'Offline map (coastline)': offline, 'OpenStreetMap (internet)': osm };
  const chosen = localStorage.getItem('mapBase') === 'osm' ? osm : offline;
  chosen.addTo(map);
  if (localStorage.getItem('mapGrid') !== '0') grid.addTo(map);
  if (localStorage.getItem('mapPorts') !== '0') ports.addTo(map);
  L.control.layers(bases, { 'Latitude / longitude grid': grid, Ports: ports }, { position: 'topright' }).addTo(map);
  map.on('baselayerchange', (e) => localStorage.setItem('mapBase', e.layer === osm ? 'osm' : 'offline'));
  map.on('overlayadd overlayremove', (e) =>
    localStorage.setItem(e.layer === grid ? 'mapGrid' : 'mapPorts', e.type === 'overlayadd' ? '1' : '0'),
  );
  map.attributionControl.addAttribution('Coastline © Natural Earth');
  L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
  // live coordinates of the pointer
  const coord = L.control({ position: 'bottomleft' });
  coord.onAdd = () => {
    const d = L.DomUtil.create('div', 'map-coord');
    d.textContent = 'Lat –  Lon –';
    return d;
  };
  coord.addTo(map);
  map.on('mousemove', (e) => {
    const ll = e.latlng.wrap();
    coord.getContainer().textContent = `${fmtDeg(ll.lat, 'N', 'S')}  ${fmtDeg(ll.lng, 'E', 'W')}   (${ll.lat.toFixed(4)}, ${ll.lng.toFixed(
      4,
    )})`;
  });
  window.addEventListener('themechange', () => {
    offline.restyle();
    grid.redraw();
  });
  const [region, view] = await Promise.all([api('/api/prefs/map_region').catch(() => null), api('/api/prefs/map_view').catch(() => null)]);
  map.setView([38, 122], 4);
  const b = applyRegion(map, region);
  if (view && Number.isFinite(view.lat) && (!b || b.contains([view.lat, view.lng])))
    map.setView([view.lat, view.lng], Math.max(view.zoom, map.getMinZoom()));
  else if (b) map.fitBounds(b);
  map._regionData = region;
  return map;
}

export { setupMap };
