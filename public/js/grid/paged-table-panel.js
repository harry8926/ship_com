import { App } from '../core/app.js';
import { TablePanel } from './table-panel.js';

const pageSizes = [10, 25, 50, 100];

export class PagedTablePanel extends TablePanel {
  constructor(section, options) {
    super(options);
    this.section = section;
    this.fields = [...section.querySelectorAll('[data-f]')];
    this.filters = {};
    this.page = 1;
    this.size = 25;
    this.total = 0;
    this.host.insertAdjacentHTML('afterend', `<nav class="bar" aria-label="${App.esc(options.paginationLabel)} pagination">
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
      </nav>`);
    this.renderControls();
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

  // Exports use the applied filters, without the page limits.
  params() {
    return this.filters;
  }

  renderFilters() {
    for (const field of this.fields) field.value = this.filters[field.dataset.f] ?? '';
  }

  renderControls() {
    const { section, size, total, page } = this;
    const pages = Math.max(1, Math.ceil(total / size));
    const custom = !pageSizes.includes(size);
    section.querySelector('[data-size]').value = custom ? 'custom' : size;
    const form = section.querySelector('[data-custom-size]');
    form.classList.toggle('hidden', !custom);
    form.querySelector('input').value = size;
    section.querySelector('[data-range]').textContent = total
      ? `${(page - 1) * size + 1}–${Math.min(total, page * size)} of ${total} ${this.o.rowLabel}` : `No ${this.o.rowLabel}`;
    section.querySelector('[data-page]').textContent = `Page ${page} of ${pages}`;
    section.querySelector('[data-prev]').disabled = page <= 1;
    section.querySelector('[data-next]').disabled = page >= pages;
  }

  async load(ask, page = this.page, filters = this.filters, size = this.size) {
    if (this.section.inert) return;
    const changingFilters = filters !== this.filters;
    this.section.inert = true;
    try {
      if (filters.from && filters.to && filters.from > filters.to) throw new Error('From date must be on or before To date');
      if (ask && this.grid.isDirty() && !(await App.confirm('Discard unsaved changes?'))) return;
      const query = App.qs({ ...filters, page, page_size: size });
      const result = await App.api(`/api/r/${this.o.resource}?${query}`);
      this.grid.setRows(this.o.mapRows ? this.o.mapRows(result.rows) : result.rows);
      this.grid.wrap.scrollTop = 0;
      this.filters = filters;
      this.page = result.page;
      this.size = result.pageSize;
      this.total = result.total;
    } catch (error) {
      App.fail(error);
    } finally {
      if (changingFilters) this.renderFilters();
      this.renderControls();
      this.section.inert = false;
    }
  }
}
