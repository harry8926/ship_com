import { Util } from '../core/util.js';

const { SHIP_STATES: STATES, SHIP_MARKERS: MARKERS } = Constants;
const { escapeHtml: esc, formatDate: fd, formatDateTime: fdt } = Util;
// fleet on a map: ship markers (top view, turned to the course) and tracks
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const bearing = (a, b) => {
  const r = Math.PI / 180,
    y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
  const x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
};
// ship markers on the maps: 'ship' (ship shape turned to the course), 'pin' (map pin), 'arrow' (direction arrow).
// The choice is kept per browser and used by every map (Ship states, Sailing, transaction track).
const markerStyle = (v) => {
  if (v && MARKERS[v]) localStorage.setItem('map.marker', v);
  const cur = localStorage.getItem('map.marker');
  return MARKERS[cur] ? cur : 'ship';
};
// icon of a ship; returns the Leaflet icon and the tooltip offset that fits it
function shipIcon(state, course, style = markerStyle(), color) {
  const status = (STATES[state] || [0, 's1'])[1];
  const deg = Number(course) || 0;
  const hasCourse = course !== null && course !== undefined && course !== '';
  const marker = (name, width, height, rotation = 0) =>
    `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true" style="--ship-heading:${rotation}deg;--ship-status:var(--${status}, #257de0);${
      /^#[\da-f]{6}$/i.test(color) ? `--ship-color:${color}` : ''
    }"><use href="/assets/svg/ship-markers.svg#${name}"/></svg>`;
  if (style === 'pin') {
    return {
      offset: [12, -24],
      icon: L.divIcon({ className: 'ship-mk pin', iconSize: [30, 40], iconAnchor: [15, 39], html: marker('pin', 30, 40) }),
    };
  }
  if (style === 'arrow') {
    const html = hasCourse ? marker('arrow', 30, 30, deg) : marker('dot', 30, 30);
    return { offset: [12, 0], icon: L.divIcon({ className: 'ship-mk arrow', iconSize: [30, 30], iconAnchor: [15, 15], html }) };
  }
  return {
    offset: [14, 0],
    icon: L.divIcon({ className: 'ship-mk', iconSize: [34, 34], iconAnchor: [17, 17], html: marker('ship', 34, 34, deg) }),
  };
}

// a <select> for the marker style; onChange is called after the choice is stored
function markerSelect(onChange) {
  const sel = document.createElement('select');
  sel.title = 'How ships are shown on the map';
  sel.innerHTML = Object.entries(MARKERS)
    .map(([v, l]) => `<option value="${v}">${l}</option>`)
    .join('');
  sel.value = markerStyle();
  sel.onchange = () => {
    markerStyle(sel.value);
    if (onChange) onChange(sel.value);
  };
  return sel;
}

// data: {states: latest per ship, tracks: [{ship_id, ship, tx, points}]}; returns the drawn positions for fitting
function drawFleet(layer, data, o = {}) {
  layer.clearLayers();
  const acc = cssVar('--acc') || '#4f6bed',
    pts = [];
  const tracks = o.showTracks === false ? [] : data.tracks || [];
  for (const t of tracks) {
    const line = t.points.map((p) => [p.lat, p.lon]);
    if (!line.length) continue;
    pts.push(...line);
    if (line.length > 1) {
      L.polyline(line, { color: '#ffffff', weight: 7, opacity: 0.85, interactive: false }).addTo(layer);
      L.polyline(line, { color: acc, weight: 3.5, opacity: 1, lineJoin: 'round' })
        .addTo(layer)
        .bindTooltip(
          `<b>${esc(t.ship)}</b> · ${esc(t.tx.sailing_no)}<br>${esc(t.tx.origin || '?')} → ${esc(t.tx.destination || '?')}<br>${
            t.points.length
          } reports since ${esc(fd(t.tx.begin_date))}`,
          { sticky: true },
        );
    }
    t.points.forEach((p, i) => {
      if (i === t.points.length - 1 && line.length > 1) return;
      const first = i === 0;
      L.circleMarker([p.lat, p.lon], {
        radius: first ? 6 : 3.5,
        color: '#fff',
        weight: 2,
        fillColor: first ? '#ffffff' : acc,
        fillOpacity: 1,
        ...(first ? { color: acc, weight: 3 } : {}),
      })
        .addTo(layer)
        .bindTooltip(
          `${first ? `<b>Start · ${esc(t.tx.sailing_no)}</b><br>` : ''}${esc(t.ship)} · ${esc(fdt(p.state_time))}<br>${esc(
            (STATES[p.state] || [''])[0],
          )}${p.speed_kn != null ? ' · ' + p.speed_kn + ' kn' : ''}${p.port ? ' · ' + esc(p.port) : ''}`,
        );
    });
  }
  for (const s of data.states || []) {
    if (s.lat == null || s.lon == null) continue;
    const tr = tracks.find((t) => t.ship_id === s.ship_id);
    let course = s.course;
    if (course == null && tr && tr.points.length > 1) {
      const p = tr.points;
      course = bearing([p[p.length - 2].lat, p[p.length - 2].lon], [p[p.length - 1].lat, p[p.length - 1].lon]);
    }
    pts.push([s.lat, s.lon]);
    const ic = shipIcon(s.state, course, o.marker, s.map_color);
    const mk = L.marker([s.lat, s.lon], { icon: ic.icon, zIndexOffset: o.selected === s.ship_id ? 2000 : 1000 }).addTo(layer);
    if (o.onClick) mk.on('click', () => o.onClick(s));
    const head = course != null && course !== '' ? ` · ${Math.round(Number(course))}°` : '';
    mk.bindTooltip(
      `<b>${esc(s.ship)}</b>${tr ? ' · ' + esc(tr.tx.sailing_no) : ''}<br><small>${esc((STATES[s.state] || [''])[0])}${
        s.port ? ' · ' + esc(s.port) : ''
      }${head}</small>`,
      {
        permanent: o.labels !== false,
        direction: 'right',
        offset: ic.offset,
        className: 'ship-label' + (o.selected === s.ship_id ? ' sel' : ''),
      },
    );
  }
  return pts;
}

export { cssVar, drawFleet, markerSelect };
