import { App } from '../core/app.js';

const E = App.esc;

export function createStockPicker({ locationOptions, fv, stockRows, tableNumber }) {
  function pickStock(grid) {
    const body = document.createElement('div');
    body.innerHTML = `
      <form class="bar">
        <label>Goods name <input type="search" name="material" size="18" autofocus></label>
        <label>Store / ship <select name="location">${locationOptions()}</select></label>
        <button type="submit" class="pri">${App.icon('search')}Search</button>
      </form>
      <p class="muted" role="status"><span data-stock-status></span> · <span data-stock-selection></span></p>
      <div class="table-scroll">
        <table class="simple" hidden>
          <thead><tr><th>Select</th><th>Goods name</th><th>Standard</th><th>Store / ship</th><th class="num">Remaining</th><th>Unit</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>`;
    const form = body.querySelector('form');
    const name = form.elements.material;
    const location = form.elements.location;
    const searchButton = form.querySelector('button');
    const status = body.querySelector('[data-stock-status]');
    const selectionCount = body.querySelector('[data-stock-selection]');
    const table = body.querySelector('table');
    const tbody = table.tBodies[0];
    const filters = fv();
    name.value = filters.material;
    location.value = filters.loc_id;
    const selected = new Map();
    const stockKey = (row) => JSON.stringify([row.loc_id, row.material, row.standard, row.unit]);
    const dialog = App.dialog({
      title: 'Add from remaining stock',
      body,
      width: '760px',
      buttons: [
        { label: 'Cancel' },
        {
          label: 'Confirm',
          cls: 'pri',
          onClick: () => {
            if (!selected.size) return false;
            const firstNewRow = grid.rows.length;
            for (const stock of selected.values()) {
              const row = grid.addRow(false);
              grid.setValue(row, 'material', stock.material);
              grid.setValue(row, 'standard', stock.standard);
              grid.setValue(row, 'unit', stock.unit);
              grid.setValue(row, 'from_loc_id', stock.loc_id);
            }
            requestAnimationFrame(() =>
              grid.focusCell(
                firstNewRow,
                grid.columns.findIndex((column) => column.key === 'quantity'),
              ),
            );
          },
        },
      ],
    });
    const confirmButton = dialog.el.querySelector('.df .pri');
    const updateSelection = () => {
      selectionCount.textContent = `${selected.size} selected`;
      confirmButton.disabled = selected.size === 0;
    };
    let matches = [];

    async function search() {
      if (searchButton.disabled) return;
      const query = name.value.trim().toLowerCase();
      searchButton.disabled = true;
      table.hidden = true;
      status.textContent = 'Loading stock…';
      try {
        const rows = await stockRows(location.value);
        matches = rows.filter(
          (row) =>
            row.quantity > 0 &&
            String(row.material ?? '')
              .toLowerCase()
              .includes(query),
        );
        tbody.innerHTML = matches
          .map(
            (row, i) => `<tr>
          <td><input type="checkbox" data-stock-index="${i}" aria-label="Select ${E(row.material)} from ${E(row.location)}"${
              selected.has(stockKey(row)) ? ' checked' : ''
            }></td>
          <td>${E(row.material)}</td><td>${E(row.standard)}</td><td>${E(row.location)}</td>
          <td class="num">${tableNumber(row.quantity, 3)}</td><td>${E(row.unit)}</td></tr>`,
          )
          .join('');
        table.hidden = matches.length === 0;
        status.textContent = matches.length ? `${matches.length} matching stock items` : 'No remaining stock matches your search.';
      } catch (error) {
        status.textContent = error.message || 'Could not load stock.';
      } finally {
        searchButton.disabled = false;
      }
    }

    form.onsubmit = (event) => {
      event.preventDefault();
      search();
    };
    tbody.onchange = (event) => {
      const checkbox = event.target;
      if (!checkbox.matches('input[data-stock-index]') || table.hidden) return;
      const stock = matches[Number(checkbox.dataset.stockIndex)];
      const key = stockKey(stock);
      if (checkbox.checked) selected.set(key, stock);
      else selected.delete(key);
      updateSelection();
    };
    updateSelection();
    search();
  }

  return pickStock;
}
