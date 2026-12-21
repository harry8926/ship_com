import { App } from '../core/app.js';
import { TablePanel } from '../grid/table-panel.js';

const pageSizes = [10, 25, 50, 100];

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

export class StateLog extends TablePanel {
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
      <div id="t"></div>
      <nav class="bar" aria-label="State log pagination">
        <label>Rows per page <select data-size>
          ${pageSizes.map((n) => `<option>${n}</option>`).join('')}
          <option value="custom">Custom</option>
        </select></label>
        <form data-custom-size class="hidden">
          <input type="number" aria-label="Custom rows per page" min="1" max="${Number.MAX_SAFE_INTEGER}" step="1" required>
          <button type="submit">Apply</button>
        </form>
        <span data-range aria-live="polite"></span><span class="sp"></span>
        <button data-prev>Previous</button><span data-page></span><button data-next>Next</button>
      </nav>`;
    super({
      host: section.querySelector('#t'), resource: 'ship_states', module: 'ships',
      columns: columns(ships), beforeSave: joinTimestamps, afterSave,
      newRow: () => newReport(Number(this.filters.ship_id) || null, latest()),
    });
    this.section = section;
    this.transactions = transactions;
    this.shipNames = new Map(ships.map((s) => [s.id, s.name]));
    this.fields = [...section.querySelectorAll('[data-f]')];
    this.filters = {};
    this.page = 1;
    this.size = 25;
    this.total = 0;
    this.renderControls();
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
    section.querySelector('[data-prev]').onclick = () => this.load(true, this.page - 1);
    section.querySelector('[data-next]').onclick = () => this.load(true, this.page + 1);
    const form = section.querySelector('[data-custom-size]');
    const input = form.querySelector('input');
    section.querySelector('[data-size]').onchange = (e) => {
      if (e.target.value !== 'custom') return this.load(true, 1, this.filters, Number(e.target.value));
      form.classList.remove('hidden');
      input.focus();
      input.select();
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      if (input.reportValidity()) this.load(true, 1, this.filters, input.valueAsNumber);
    };
  }

  // The export uses every matching report, independent of the current page.
  params() {
    return this.filters;
  }

  renderControls() {
    const { section, filters, size, total, page } = this;
    const select = section.querySelector('[data-f=transaction_id]');
    const options = this.transactions.filter((t) => !filters.ship_id || t.ship_id === Number(filters.ship_id));
    select.replaceChildren(new Option('All transactions', ''));
    for (const t of options) {
      const ship = this.shipNames.get(t.ship_id);
      select.add(new Option(`${ship} · ${t.sailing_no} (${t.year})`, t.id));
    }
    for (const field of this.fields) field.value = filters[field.dataset.f] || '';
    const pages = Math.max(1, Math.ceil(total / size));
    const custom = !pageSizes.includes(size);
    section.querySelector('[data-size]').value = custom ? 'custom' : size;
    const form = section.querySelector('[data-custom-size]');
    form.classList.toggle('hidden', !custom);
    form.querySelector('input').value = size;
    section.querySelector('[data-range]').textContent = total
      ? `${(page - 1) * size + 1}–${Math.min(total, page * size)} of ${total} reports` : 'No reports';
    section.querySelector('[data-page]').textContent = `Page ${page} of ${pages}`;
    section.querySelector('[data-prev]').disabled = page <= 1;
    section.querySelector('[data-next]').disabled = page >= pages;
  }

  async load(ask, page = this.page, filters = this.filters, size = this.size) {
    if (this.section.inert) return;
    this.section.inert = true;
    try {
      if (filters.from && filters.to && filters.from > filters.to) throw new Error('From date must be on or before To date');
      if (ask && this.grid.isDirty() && !(await App.confirm('Discard unsaved ship state changes?'))) return;
      const query = App.qs({ ...filters, page, page_size: size });
      const result = await App.api('/api/r/ship_states?' + query);
      this.grid.setRows(result.rows.map(splitTimestamp));
      this.grid.wrap.scrollTop = 0;
      this.filters = filters;
      this.page = result.page;
      this.size = result.pageSize;
      this.total = result.total;
    } catch (error) {
      App.fail(error);
    } finally {
      this.renderControls();
      this.section.inert = false;
    }
  }
}
