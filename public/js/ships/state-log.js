import { App } from '../core/app.js';
import { PagedTablePanel } from '../grid/paged-table-panel.js';

const columns = (ships) => [
  { key: 'ship_id', title: 'Ship', type: 'select', options: App.opts(ships), width: 110 },
  { key: 'report_date', title: 'Date', type: 'date', width: 134 },
  { key: 'report_time', title: 'Time', type: 'time', width: 160 },
  { key: 'state', title: 'State', type: 'select', options: Object.entries(App.STATES).map(([v, [l]]) => ({ v, l })), width: 140 },
  { key: 'lat', title: 'Latitude', type: 'number', decimals: 5, width: 90 },
  { key: 'lon', title: 'Longitude', type: 'number', decimals: 5, width: 90 },
  { key: 'speed_kn', title: 'Speed (kn)', type: 'number', width: 70 },
  { key: 'course', title: 'Course (°)', type: 'number', width: 70 },
  { key: 'port', title: 'Port / target', width: 130 },
  { key: 'note', title: 'Note', width: 180 },
];

// The API stores one local DATETIME. Preserve seconds when editing other cells.
function splitTimestamp(row) {
  const [report_date, report_time] = row.state_time.split(/[ T]/);
  return { ...row, report_date, report_time };
}

function joinTimestamps({ rows }) {
  for (const row of rows) {
    row.state_time = row.report_date && row.report_time ? `${row.report_date} ${row.report_time}` : null;
    delete row.report_date;
    delete row.report_time;
  }
}

function newReport(ship, latest) {
  const last = latest.find((s) => s.ship_id === ship);
  return {
    ship_id: ship,
    report_date: App.today(),
    report_time: new Date().toTimeString().slice(0, 8),
    state: last?.state || 'landing',
    lat: last?.lat ?? null,
    lon: last?.lon ?? null,
    port: last?.port || null,
  };
}

export class StateLog extends PagedTablePanel {
  constructor(section, { ships, transactions }, latest, afterSave) {
    section.innerHTML = `<h2>Ship state log</h2>
      <div class="card bar" id="fb">
        <label>Ship <select data-f="ship_id"><option value="">All ships</option>
          ${ships.map((s) => `<option value="${s.id}">${App.esc(s.name)}</option>`).join('')}</select></label>
        <label>Transaction <select data-f="transaction_id"></select></label>
        <label>From <input type="date" data-f="from"></label>
        <label>To <input type="date" data-f="to"></label>
        <button type="button" data-reset>Clear filters</button>
      </div>
      <div id="t"></div>`;
    super(section, {
      paginationLabel: 'State log', rowLabel: 'reports', mapRows: (rows) => rows.map(splitTimestamp),
      host: section.querySelector('#t'), resource: 'ship_states', module: 'ships',
      columns: columns(ships), beforeSave: joinTimestamps, afterSave,
      newRow: () => newReport(Number(this.filters.ship_id) || null, latest()),
    });
    this.transactions = transactions;
    this.shipNames = new Map(ships.map((s) => [s.id, s.name]));
    this.renderFilters();
    if (this.canEdit) this.bar.querySelector('.extra').textContent = 'Select a row, then click the map to set its position.';
    section.querySelector('#fb').onchange = (event) => {
      const filters = Object.fromEntries(this.fields.map((field) => [field.dataset.f, field.value]));
      if (event.target.dataset.f === 'ship_id') filters.transaction_id = '';
      if (event.target.dataset.f === 'transaction_id' && filters.transaction_id) {
        const tx = transactions.find((t) => t.id === Number(filters.transaction_id));
        filters.ship_id = String(tx.ship_id);
      }
      this.load(true, 1, filters);
    };
    section.querySelector('[data-reset]').onclick = () => this.load(true, 1, {});
  }

  renderFilters() {
    const { section, filters } = this;
    const select = section.querySelector('[data-f=transaction_id]');
    const options = this.transactions.filter((t) => !filters.ship_id || t.ship_id === Number(filters.ship_id));
    select.replaceChildren(new Option('All transactions', ''));
    for (const t of options) {
      const ship = this.shipNames.get(t.ship_id);
      select.add(new Option(`${ship} · ${t.sailing_no} (${t.year})`, t.id));
    }
    super.renderFilters();
  }
}
