import { bindGridShortcuts } from './shortcuts.js';
import { App } from '../core/app.js';
import { GridCells } from './cells.js';
import { bindGridEvents } from './events.js';
import { goods, GridSuggestions } from './suggestions.js';

// Spreadsheet-like grid with keyboard navigation, plus TablePanel (toolbar + load/save/export for one resource).
export class Grid extends GridCells {
  static goods = goods;
  // columns: [{key, title, type: text|number|int|date|time|datetime|select|check|readonly|image, width, options, decimals, trimZeros, sum, readOnly, render,
  //            suggest}]
  // suggest (text cells): { search: async (text, row) => items, item: (it) => html, pick: (it, row) => ({ key: value, ... }) }
  //   shows a list under the cell while typing; ↓ ↑ choose, Enter or click fills the row, Esc closes. See Grid.goods().
  constructor(host, o) {
    super();
    this.host = typeof host === 'string' ? document.querySelector(host) : host;
    this.o = { readOnly: false, ...o };
    this.columns = o.columns;
    this.rows = [];
    this.deleted = [];
    this.sel = new Set();
    this.seq = 0;
    Grid.all.add(this);
    this.wrap = document.createElement('div');
    this.wrap.className = 'gwrap' + (o.short ? ' short' : '');
    this.table = document.createElement('table');
    this.table.className = 'g';
    this.table.tabIndex = -1; // holds the focus after a row is finished with Enter
    this.finished = null; // row whose last cell was confirmed with Enter
    this.wrap.appendChild(this.table);
    this.host.appendChild(this.wrap);
    this.suggestions = new GridSuggestions(this);
    bindGridEvents(this);
    this.render();
  }

  activate() {
    if (this.panel) Grid.active = this.panel;
  }

  static anyDirty() {
    return [...Grid.all].some((g) => g.host.isConnected && (g.isDirty() || g.o.metadata?.isDirty()));
  }

  setRows(rows) {
    this.rows = rows.map((r) => ({ ...r, _k: ++this.seq, _st: '' }));
    this.deleted = [];
    this.sel.clear();
    this.render();
  }

  isDirty() {
    return this.deleted.length > 0 || this.rows.some((r) => r._st || r._orderChanged);
  }

  getChanges() {
    const strip = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_') && !k.endsWith('__label')));
    // Moving a saved row only needs to update its position.
    const key = this.o.orderKey;
    const rows = this.rows.filter((r) => r._st || r._orderChanged).map((r) => (r._st ? strip(r) : { id: r.id, [key]: r[key] }));
    return { rows, deleted: [...this.deleted] };
  }

  addRow(focus = true, at) {
    const row = { ...(this.o.newRow ? this.o.newRow() : {}), _k: ++this.seq, _st: 'new' };
    const idx = at === undefined ? this.rows.length : at;
    const key = this.o.orderKey;
    if (key && at === undefined) row[key] = this.rows.reduce((max, r) => Math.max(max, Number(r[key]) || 0), 0) + 1;
    this.rows.splice(idx, 0, row);
    if (key && at !== undefined) this.renumberRows();
    this.render();
    this.select(row);
    if (focus) this.focusCell(idx, this.firstEditable());
    return row;
  }

  renumberRows() {
    const key = this.o.orderKey;
    this.rows.forEach((row, i) => {
      if (Number(row[key]) === i + 1) return;
      row[key] = i + 1;
      row._orderChanged = true;
    });
  }

  insertSelected(after) {
    const selected = this.selectedRows();
    if (!selected.length) {
      App.toast('Select a row first');
      return;
    }
    const anchor = after ? selected[selected.length - 1] : selected[0];
    this.addRow(true, this.rows.indexOf(anchor) + (after ? 1 : 0));
  }

  moveSelected(step) {
    if (!this.sel.size) {
      App.toast('Select a row first');
      return;
    }
    // Visit the leading edge first so each selected group moves one place in order.
    const rows = this.rows;
    let firstMoved;
    for (let i = step < 0 ? 1 : rows.length - 2; i >= 0 && i < rows.length; i -= step) {
      const j = i + step;
      if (!this.sel.has(rows[i]._k) || this.sel.has(rows[j]._k)) continue;
      firstMoved ??= rows[i];
      [rows[i], rows[j]] = [rows[j], rows[i]];
    }
    if (!firstMoved) return;
    this.renumberRows();
    this.render();
    this.table.querySelector(`tr[data-k="${firstMoved._k}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  appendRows(rows) {
    for (const row of rows) this.rows.push({ ...row, _k: ++this.seq, _st: 'new' });
    this.render();
  }

  deleteSelected() {
    const del = this.rows.filter((r) => this.sel.has(r._k));
    if (!del.length) {
      App.toast('Select a row first (click the row number)');
      return 0;
    }
    del.forEach((r) => {
      if (r.id) this.deleted.push(r.id);
    });
    this.rows = this.rows.filter((r) => !this.sel.has(r._k));
    this.sel.clear();
    this.render();
    if (this.o.onChange) this.o.onChange(null, null);
    return del.length;
  }

  selected() {
    return this.rows.find((r) => this.sel.has(r._k)) || null;
  }
  selectedRows() {
    return this.rows.filter((r) => this.sel.has(r._k));
  }

  select(row, add) {
    if (!add) this.sel.clear();
    if (row) {
      if (add && this.sel.has(row._k)) this.sel.delete(row._k);
      else this.sel.add(row._k);
    }
    this.syncSelection();
    this.selectionChanged(row);
  }

  syncSelection() {
    this.table.querySelectorAll('tbody tr').forEach((tr) => {
      const selected = this.sel.has(Number(tr.dataset.k));
      tr.classList.toggle('sel', selected);
      if (this.o.rowCheckboxes) tr.querySelector('.row-selector').checked = selected;
    });
    if (this.o.rowCheckboxes) {
      const all = this.table.querySelector('thead .row-selector');
      all.disabled = !this.rows.length;
      all.checked = this.rows.length > 0 && this.sel.size === this.rows.length;
      all.indeterminate = this.sel.size > 0 && !all.checked;
    }
  }

  selectionChanged(row) {
    if (this.o.sumSelection) this.renderFoot();
    if (this.o.onSelect) this.o.onSelect(row);
  }

  firstEditable() {
    return this.columns.findIndex((c) => this.editable(c));
  }

  // set a value from code (e.g. computed cash) and refresh the cell
  setValue(row, key, v) {
    row[key] = v;
    if (row._st === '') row._st = 'dirty';
    this.updateCell(row, key);
    this.updateRowState(row);
    this.renderFoot();
  }

  updateCell(row, key) {
    const tr = this.table.querySelector(`tbody tr[data-k="${row._k}"]`);
    const ci = this.columns.findIndex((c) => c.key === key);
    if (!tr || ci < 0) return;
    const td = tr.children[ci + 1];
    const c = this.columns[ci];
    const inp = td.querySelector('input,select');
    if (inp && document.activeElement !== inp) {
      if (c.type === 'check') inp.checked = !!Number(row[key]);
      else inp.value = this.inputValue(c, row[key]);
    } else if (!inp) td.innerHTML = this.cellHtml(c, row);
  }

  updateRowState(row) {
    const tr = this.table.querySelector(`tbody tr[data-k="${row._k}"]`);
    if (tr) {
      tr.classList.toggle('new', row._st === 'new');
      tr.classList.toggle('dirty', row._st === 'dirty');
    }
  }

  rowOf(el) {
    const tr = el.closest('tr[data-k]');
    return tr ? this.rows.find((r) => r._k === Number(tr.dataset.k)) : null;
  }

  focusCell(ri, ci) {
    const tr = this.table.querySelectorAll('tbody tr')[ri];
    if (!tr) return;
    const el = tr.children[ci + 1]?.querySelector('input,select');
    if (el) {
      el.focus();
      if (el.select && el.type === 'text') el.select();
    }
  }

  finishRow(row) {
    this.finished = row;
    this.select(row);
    this.table.focus({ preventScroll: true });
  }

  move(row, ci, dir) {
    let ri = this.rows.indexOf(row);
    const ed = this.columns.map((c, i) => (this.editable(c) ? i : -1)).filter((i) => i >= 0);
    let k = ed.indexOf(ci) + dir;
    if (k >= ed.length) {
      k = 0;
      ri++;
      if (ri >= this.rows.length) {
        this.addRow(true);
        return;
      }
    } else if (k < 0) {
      k = ed.length - 1;
      ri--;
      if (ri < 0) return;
    }
    this.focusCell(ri, ed[k]);
  }
}
Grid.all = new Set();
Grid.active = null;

bindGridShortcuts(Grid);
