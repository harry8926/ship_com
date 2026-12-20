import { App } from '../core/app.js';
import { setupMap } from '../maps/base.js';
import { drawFleet } from '../maps/fleet.js';

const E = App.esc;

export function createFleet({ m, lk, getShip, selectShip, shipName, fillShips }) {
  let latest = [];
  let tracks = [];
  // ship state
  let smap = null;
  let slay = null;
  const fleetPageSize = m.querySelector('#fleet-page-size');
  const fleetCustomSize = m.querySelector('#fleet-custom-size');
  const fleetCustomRows = m.querySelector('#fleet-custom-rows');
  const fleetRows = m.querySelector('#flist tbody');
  const fleetRange = m.querySelector('#fleet-range');
  const fleetPrev = m.querySelector('#fleet-prev');
  const fleetNext = m.querySelector('#fleet-next');
  let rowsPerPage = Number(fleetPageSize.value);
  let fleetPage = 0;

  async function loadStates() {
    try {
      [latest, tracks] = await Promise.all([App.api('/api/ships/latest'), App.api('/api/ships/tracks')]);
    } catch {
      latest = [];
      tracks = [];
    }
    fillShips(latest);
    showState();
  }

  function showState() {
    const ship = getShip();
    const card = m.querySelector('#sstate');
    card.classList.toggle('hidden', !ship);
    if (!ship) {
      showFleet(false);
      return;
    }
    const s = latest.find((x) => x.ship_id === ship) || {};
    const t = tracks.find((x) => x.ship_id === ship);
    const cell = (label, value) => `<div><div class="muted">${label}</div><div class="ship-state-value">${value}</div></div>`;

    card.innerHTML = `
      <div class="card-h">
        <span class="ship-state-icon ic">${App.icon('ship')}</span>
        <div><h2>${E(shipName(ship))}</h2><span class="muted">State of the ship</span></div>
        <span class="sp"></span>
        ${
          s.state
            ? `<span class="ship-state-badge badge ${s.state}">${App.STATES[s.state][0]}</span>`
            : '<span class="badge">No report yet</span>'
        }
        ${App.can('ships') ? '<a href="/ships.html" class="ship-states-link">Ship states →</a>' : ''}
      </div>
      <div class="ship-state-fields">
        ${cell('Reported', s.state_time ? E(App.fdt(s.state_time)) : '–')}
        ${cell('Port / target', E(s.port || '–'))}
        ${cell('Position', s.lat != null ? `${s.lat}, ${s.lon}` : '–')}
        ${cell('Speed / course', s.speed_kn != null || s.course != null ? `${s.speed_kn ?? '–'} kn · ${s.course ?? '–'}°` : '–')}
        ${cell(
          'Current transaction',
          t
            ? `<a href="/transaction.html?id=${t.tx.id}">${E(t.tx.sailing_no)}</a> <span class="badge ${t.tx.status}">${t.tx.status}</span>`
            : '–',
        )}
        ${cell('Route', t ? `${E(t.tx.origin || '?')} → ${E(t.tx.destination || '?')}` : '–')}
      </div>
      ${s.note ? `<p class="ship-state-note muted">${E(s.note)}</p>` : ''}`;
    showFleet(false);
  }

  // all ships on one map: last reported position (and the track of the current transaction); click a ship to select it
  let fitted = false;
  let mapP = null;

  function age(t) {
    if (!t) return '';
    const h = (Date.now() - new Date(String(t).replace(' ', 'T')).getTime()) / 3600000;
    if (h < 1) return 'just now';
    return h < 48 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' days ago';
  }

  function showFleetRows() {
    const total = lk.ships.length;
    const lastPage = Math.max(0, Math.ceil(total / rowsPerPage) - 1);
    fleetPage = Math.max(0, Math.min(fleetPage, lastPage));
    const start = fleetPage * rowsPerPage;
    const end = Math.min(start + rowsPerPage, total);
    fleetRows.innerHTML = lk.ships
      .slice(start, end)
      .map((sh) => {
        const s = latest.find((x) => x.ship_id === sh.id) || {};
        const pos =
          s.lat != null
            ? `${Math.abs(s.lat).toFixed(3)}°${s.lat >= 0 ? 'N' : 'S'} ${Math.abs(s.lon).toFixed(3)}°${s.lon >= 0 ? 'E' : 'W'}`
            : '–';
        return `
          <tr data-id="${sh.id}" class="clickable ${sh.id === getShip() ? 'sel' : ''}">
            <td><b>${E(sh.name)}</b>${s.port ? `<br><small class="muted">${E(s.port)}</small>` : ''}</td>
            <td>${s.state ? `<span class="badge ${s.state}">${App.STATES[s.state][0]}</span>` : '<span class="muted">–</span>'}</td>
            <td>
              <span class="position-coordinates">${pos}</span>
              ${s.state_time ? `<br><small class="muted" title="${E(App.fdt(s.state_time))}">${age(s.state_time)}</small>` : ''}
            </td>
          </tr>`;
      })
      .join('');
    fleetRange.textContent = total ? `${start + 1}–${end} of ${total} ships` : 'No ships';
    fleetPrev.disabled = fleetPage === 0;
    fleetNext.disabled = fleetPage === lastPage;
  }

  function showFleet(fit) {
    showFleetRows();
    const map = m.querySelector('#smap');
    if (!window.L) {
      map.classList.add('hidden');
      return;
    }
    const draw = () => {
      if (m.querySelector('#tab-state').classList.contains('hidden')) return;
      const pts = drawFleet(
        slay,
        { states: latest, tracks },
        {
          showTracks: m.querySelector('#ftracks').checked,
          selected: getShip() || null,
          onClick: (s) => selectShip(s.ship_id),
        },
      );
      smap.invalidateSize();
      if ((fit || !fitted) && pts.length) {
        smap.fitBounds(pts, { padding: [30, 30], maxZoom: 7 });
        fitted = true;
      }
    };
    if (!mapP) {
      mapP = setupMap(map, { scrollWheelZoom: true }).then((mp) => {
        smap = mp;
        slay = L.layerGroup().addTo(mp);
        new ResizeObserver(() => mp.invalidateSize({ debounceMoveend: true })).observe(map);
      });
    }
    mapP.then(draw).catch(() => {});
  }

  function panToShip() {
    const s = latest.find((x) => x.ship_id === getShip());
    if (smap && s && s.lat != null) smap.panTo([s.lat, s.lon]);
  }

  m.querySelector('#flist').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (tr) selectShip(Number(tr.dataset.id)).then(panToShip);
  });
  function setRowsPerPage(size) {
    rowsPerPage = size;
    fleetPage = 0;
    showFleetRows();
  }
  fleetPageSize.addEventListener('change', () => {
    const custom = fleetPageSize.value === 'custom';
    fleetCustomSize.classList.toggle('hidden', !custom);
    if (custom) {
      fleetCustomRows.focus();
    } else {
      setRowsPerPage(Number(fleetPageSize.value));
    }
  });
  fleetCustomSize.addEventListener('submit', (e) => {
    e.preventDefault();
    if (fleetCustomRows.reportValidity()) setRowsPerPage(fleetCustomRows.valueAsNumber);
  });
  fleetPrev.addEventListener('click', () => {
    fleetPage -= 1;
    showFleetRows();
  });
  fleetNext.addEventListener('click', () => {
    fleetPage += 1;
    showFleetRows();
  });
  m.querySelector('#ftracks').addEventListener('change', () => showFleet(false));
  m.querySelector('#ffit').addEventListener('click', () => showFleet(true));

  return { loadStates, showState, panToShip, showFleet, getLatest: () => latest };
}
