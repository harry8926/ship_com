import { App } from '../core/app.js';

export function renderSailingLayout(m) {
  const { FLEET_PAGE_SIZES, FLEET_DEFAULT_PAGE_SIZE } = Constants;

  m.innerHTML = `
    <h1>Sailing</h1>
    <div class="tabs" id="tabs">
      <button data-tab="tx">Transactions</button>
      <button data-tab="state">Ship state</button>
      <button data-tab="sal">Normal salary by marine role</button>
    </div>

    <div class="bar card" id="shipbar">
      <label><b>Ship</b> <select id="ship"></select></label>
      <fieldset id="yearbox" aria-label="Transaction year" disabled>
        <label for="year">Year</label>
        <button type="button" class="iconbtn" id="previous-year" aria-label="Previous year" title="Previous year">${App.icon(
          'minus',
        )}</button>
        <select id="year"></select>
        <button type="button" class="iconbtn" id="next-year" aria-label="Next year" title="Next year">${App.icon('plus')}</button>
      </fieldset>
    </div>

    <div id="tab-state" class="hidden">
      <div class="card" id="sstate"></div>
      <div class="fleet-card card">
        <div class="card-h">
          <h2>Current position of all ships</h2>
          <span class="sp"></span>
          <label class="muted"><input type="checkbox" id="ftracks" checked> Tracks of current transactions</label>
          <button id="ffit" class="iconbtn" title="Show all ships">${App.icon('map')}</button>
        </div>
        <div id="smap" class="sailing-map"></div>
        <div id="flist" class="sailing-fleet">
          <table class="g">
            <thead><tr><th>Ship</th><th>State</th><th>Position</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <nav class="bar" aria-label="Ship state table pagination">
          <label>Rows per page
            <select id="fleet-page-size">
              ${FLEET_PAGE_SIZES.map(
                (size) => `<option value="${size}"${size === FLEET_DEFAULT_PAGE_SIZE ? ' selected' : ''}>${size}</option>`,
              ).join('')}
              <option value="custom">Custom</option>
            </select>
          </label>
          <form id="fleet-custom-size" class="hidden">
            <input id="fleet-custom-rows" aria-label="Custom rows per page" type="number" min="1" max="${
              Number.MAX_SAFE_INTEGER
            }" step="1" value="${FLEET_DEFAULT_PAGE_SIZE}" required>
            <button type="submit">Apply</button>
          </form>
          <span class="sp"></span>
          <span id="fleet-range" class="muted" role="status"></span>
          <button type="button" id="fleet-prev" disabled>Previous</button>
          <button type="button" id="fleet-next" disabled>Next</button>
        </nav>
      </div>
    </div>

    <div id="tab-tx">
      <div id="tbl"></div>
      <p class="muted">
        Double-click a transaction (or use “Open”) to edit its goods, cash, crew, salary, budget and profit.
        Choose the ship of a transaction in the “Ship” column.
      </p>
      <div class="sailing-profit card">
        <div class="card-h">
          <h2 id="pctitle">Profit by sailing transaction</h2>
          <span class="sp"></span>
          <span class="muted">income − expense − salary − fees · click a column to open it</span>
        </div>
        <div id="pchart"></div>
        <div id="psum" class="muted"></div>
      </div>
    </div>

    <div id="tab-sal" class="hidden">
      <div id="sal"></div>
      <p class="muted">The monthly salary is used when a marine is added to a sailing (daily salary = monthly / 30).</p>
    </div>`;
}
