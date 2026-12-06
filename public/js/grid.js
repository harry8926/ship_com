// Spreadsheet-like grid with keyboard navigation, plus TablePanel (toolbar + load/save/export for one resource).
/* global App */
class Grid {
  // columns: [{key, title, type: text|number|int|date|datetime|select|check|readonly|image, width, options, decimals, sum, readOnly, render}]
  constructor(host, o) {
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
    this.table.tabIndex = -1;     // holds the focus after a row is finished with Enter
    this.finished = null;         // row whose last cell was confirmed with Enter; the next Enter adds a row
    this.wrap.appendChild(this.table);
    this.host.appendChild(this.wrap);
    this.bind();
    this.render();
  }

  static anyDirty() { return [...Grid.all].some((g) => g.host.isConnected && g.isDirty()); }

  editable(c) { return !this.o.readOnly && !c.readOnly && !['readonly', 'image'].includes(c.type); }
  options(c, row) { return typeof c.options === 'function' ? c.options(row) : c.options || []; }

  setRows(rows) {
    this.rows = rows.map((r) => ({ ...r, _k: ++this.seq, _st: '' }));
    this.deleted = [];
    this.sel.clear();
    this.render();
  }

  isDirty() { return this.deleted.length > 0 || this.rows.some((r) => r._st); }

  getChanges() {
    const strip = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_') && !k.endsWith('__label')));
    return { rows: this.rows.filter((r) => r._st).map(strip), deleted: [...this.deleted] };
  }

  addRow(focus = true, at) {
    const row = { ...(this.o.newRow ? this.o.newRow() : {}), _k: ++this.seq, _st: 'new' };
    const idx = at === undefined ? this.rows.length : at;
    this.rows.splice(idx, 0, row);
    this.render();
    this.select(row);
    if (focus) this.focusCell(idx, this.firstEditable());
    return row;
  }

  deleteSelected() {
    const del = this.rows.filter((r) => this.sel.has(r._k));
    if (!del.length) { App.toast('Select a row first (click the row number)'); return 0; }
    del.forEach((r) => { if (r.id) this.deleted.push(r.id); });
    this.rows = this.rows.filter((r) => !this.sel.has(r._k));
    this.sel.clear();
    this.render();
    if (this.o.onChange) this.o.onChange(null, null);
    return del.length;
  }

  selected() { return this.rows.find((r) => this.sel.has(r._k)) || null; }
  selectedRows() { return this.rows.filter((r) => this.sel.has(r._k)); }

  select(row, add) {
    if (!add) this.sel.clear();
    if (row) { if (add && this.sel.has(row._k)) this.sel.delete(row._k); else this.sel.add(row._k); }
    this.table.querySelectorAll('tbody tr').forEach((tr) => tr.classList.toggle('sel', this.sel.has(Number(tr.dataset.k))));
    if (this.o.onSelect) this.o.onSelect(row);
  }

  firstEditable() { return this.columns.findIndex((c) => this.editable(c)); }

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
    if (tr) { tr.classList.toggle('new', row._st === 'new'); tr.classList.toggle('dirty', row._st === 'dirty'); }
  }

  // numbers are shown formatted (1,234.50) and edited raw (1234.5)
  numText(c, v) {
    if (v === null || v === undefined || v === '') return '';
    const n = Number(String(v).replace(/,/g, ''));
    if (!Number.isFinite(n)) return String(v);
    if (c.type === 'int') return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
    const d = c.decimals ?? 2;
    return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: Math.max(d, 6) });
  }
  numRaw(v) {
    if (v === null || v === undefined || v === '') return '';
    const n = Number(String(v).replace(/,/g, ''));
    return Number.isFinite(n) ? String(n) : String(v);
  }
  inputValue(c, v) {
    if (c.type === 'number' || c.type === 'int') return this.numText(c, v);
    if (v === null || v === undefined) return '';
    if (c.type === 'datetime') return String(v).replace(' ', 'T').slice(0, 16);
    if (c.type === 'date') return String(v).slice(0, 10);
    return String(v);
  }

  display(c, row) {
    const v = row[c.key];
    if (c.render) return c.render(row);
    if (c.type === 'select') {
      const o = this.options(c, row).find((x) => String(x.v) === String(v));
      return App.esc(o ? o.l : row[c.key + '__label'] ?? v ?? '');
    }
    if (c.type === 'check') return v && Number(v) ? App.icon('check') : '';
    if (c.type === 'image') return v ? `<img class="thumb" src="/uploads/${App.esc(v)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '';
    if (c.type === 'number') return App.fmt(v, c.decimals ?? 2);
    if (c.type === 'date') return App.esc(App.fd(v));
    if (c.type === 'datetime') return App.esc(App.fdt(v));
    return App.esc(v ?? '');
  }

  cellHtml(c, row) {
    const v = row[c.key];
    if (!this.editable(c)) return `<div class="ro ${['number', 'int'].includes(c.type) ? 'num' : ''}">${this.display(c, row)}</div>`;
    switch (c.type) {
      case 'select': {
        const opts = this.options(c, row);
        const known = v === null || v === undefined || v === '' || opts.some((o) => String(o.v) === String(v));
        return `<select><option value=""></option>${known ? '' : `<option value="${App.esc(v)}" selected>${App.esc(row[c.key + '__label'] ?? v)}</option>`}${opts
          .map((o) => `<option value="${App.esc(o.v)}"${String(o.v) === String(v) ? ' selected' : ''}>${App.esc(o.l)}</option>`).join('')}</select>`;
      }
      case 'check': return `<input type="checkbox"${v && Number(v) ? ' checked' : ''}>`;
      case 'date': return `<input type="date" value="${App.esc(this.inputValue(c, v))}">`;
      case 'datetime': return `<input type="datetime-local" value="${App.esc(this.inputValue(c, v))}">`;
      case 'number': case 'int': return `<input class="num" inputmode="${c.type === 'int' ? 'numeric' : 'decimal'}" data-num="${c.type}" value="${App.esc(this.inputValue(c, v))}">`;
      default: return `<input value="${App.esc(this.inputValue(c, v))}">`;
    }
  }

  render() {
    const cols = this.columns;
    const head = `<thead><tr><th class="rn">#</th>${cols.map((c) => `<th style="${c.width ? `min-width:${c.width}px` : ''}">${App.esc(c.title)}</th>`).join('')}</tr></thead>`;
    const body = this.rows.map((r, i) => `<tr data-k="${r._k}" class="${r._st}${this.sel.has(r._k) ? ' sel' : ''} ${this.o.rowClass ? this.o.rowClass(r) || '' : ''}">
      <td class="rn">${i + 1}</td>${cols.map((c) => `<td>${this.cellHtml(c, r)}</td>`).join('')}</tr>`).join('');
    this.table.innerHTML = `${head}<tbody>${body}</tbody><tfoot></tfoot>`;
    App.dateFields(this.table);
    this.renderFoot();
  }

  sums() {
    const s = {};
    this.columns.filter((c) => c.sum).forEach((c) => { s[c.key] = this.rows.reduce((a, r) => a + (Number(String(r[c.key] ?? '').replace(/,/g, '')) || 0), 0); });
    return s;
  }

  renderFoot() {
    const foot = this.table.querySelector('tfoot');
    if (!this.columns.some((c) => c.sum)) { foot.innerHTML = this.rows.length ? '' : `<tr><td colspan="${this.columns.length + 1}" class="muted">No rows</td></tr>`; return; }
    const s = this.sums();
    foot.innerHTML = `<tr><td class="rn">Σ</td>${this.columns.map((c, i) => `<td class="num">${c.sum ? App.fmt(s[c.key], c.type === 'int' ? 0 : c.decimals ?? 2)
      : i === 0 ? `<span class="muted">${this.rows.length} rows</span>` : ''}</td>`).join('')}</tr>`;
  }

  rowOf(el) { const tr = el.closest('tr[data-k]'); return tr ? this.rows.find((r) => r._k === Number(tr.dataset.k)) : null; }

  focusCell(ri, ci) {
    const tr = this.table.querySelectorAll('tbody tr')[ri];
    if (!tr) return;
    const el = tr.children[ci + 1]?.querySelector('input,select');
    if (el) { el.focus(); if (el.select && el.type === 'text') el.select(); }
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
      k = 0; ri++;
      if (ri >= this.rows.length) { this.addRow(true); return; }
    } else if (k < 0) { k = ed.length - 1; ri--; if (ri < 0) return; }
    this.focusCell(ri, ed[k]);
  }

  bind() {
    const t = this.table;
    const change = (e) => {
      const el = e.target;
      if (!el.matches('input,select')) return;
      const row = this.rowOf(el);
      const ci = [...el.closest('tr').children].indexOf(el.closest('td')) - 1;
      const c = this.columns[ci];
      if (!row || !c) return;
      let v = c.type === 'check' ? (el.checked ? 1 : 0) : el.value;
      if (el.dataset.num) v = String(v).replace(/[,\s]/g, '');
      if (c.type === 'datetime' && v) v = v.replace('T', ' ');
      if (c.type === 'select' && v !== '') { const o = this.options(c, row).find((x) => String(x.v) === v); if (o) v = o.v; }
      if (v === '' && c.type !== 'text') v = null;
      row[c.key] = v;
      if (row._st === '') row._st = 'dirty';
      this.updateRowState(row);
      if (this.o.onChange) this.o.onChange(row, c.key);
      this.renderFoot();
    };
    t.addEventListener('input', change);
    t.addEventListener('change', (e) => { if (e.target.matches('select,input[type=checkbox],input[type=date],input[type=datetime-local]')) change(e); });
    // number cells: raw value while editing, formatted value afterwards
    t.addEventListener('focusin', (e) => {
      const el = e.target;
      if (!el.dataset || !el.dataset.num) return;
      const r = this.rowOf(el), c = this.columns[[...el.closest('tr').children].indexOf(el.closest('td')) - 1];
      if (r && c) { el.value = this.numRaw(r[c.key]); el.select(); }
    });
    t.addEventListener('focusout', (e) => {
      const el = e.target;
      if (!el.dataset || !el.dataset.num) return;
      const r = this.rowOf(el), c = this.columns[[...el.closest('tr').children].indexOf(el.closest('td')) - 1];
      if (r && c) el.value = this.numText(c, r[c.key]);
    });
    t.addEventListener('beforeinput', (e) => {
      const el = e.target;
      if (!el.dataset || !el.dataset.num || !e.data) return;
      const ok = el.dataset.num === 'int' ? /^[0-9,\s-]+$/ : /^[0-9.,\s-]+$/;
      if (!ok.test(e.data)) e.preventDefault();
    });
    t.addEventListener('focusin', (e) => { const r = this.rowOf(e.target); if (r && !this.sel.has(r._k)) this.select(r); Grid.active = this.panel || Grid.active; });
    t.addEventListener('click', (e) => {
      const r = this.rowOf(e.target);
      Grid.active = this.panel || Grid.active;
      if (r && e.target.closest('td.rn')) this.select(r, e.ctrlKey || e.metaKey);
      else if (r && !e.target.matches('input,select')) this.select(r);
      if (r && e.target.closest('td') && !e.target.matches('input,select') && this.o.onCellClick) {
        const ci = [...e.target.closest('tr').children].indexOf(e.target.closest('td')) - 1;
        this.o.onCellClick(r, this.columns[ci]);
      }
    });
    t.addEventListener('dblclick', (e) => { const r = this.rowOf(e.target); if (r && this.o.onDblClick && (e.target.closest('td.rn') || !e.target.matches('input,select'))) this.o.onDblClick(r); });
    t.addEventListener('keydown', (e) => {
      const el = e.target;
      if (!el.matches('input,select')) return;
      const row = this.rowOf(el);
      const ci = [...el.closest('tr').children].indexOf(el.closest('td')) - 1;
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.ctrlKey && !e.altKey)) {
        e.preventDefault();
        if (el.tagName === 'INPUT' && el.type !== 'checkbox') change({ target: el });
        const ed = this.columns.map((c, i) => (this.editable(c) ? i : -1)).filter((i) => i >= 0);
        // Enter on the last cell finishes the row: editing stops, the row stays selected, the next Enter adds a row
        if (e.key === 'Enter' && !e.shiftKey && ci === ed[ed.length - 1]) { this.finishRow(row); return; }
        this.move(row, ci, e.shiftKey ? -1 : 1);
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && el.tagName === 'INPUT' && !['date', 'datetime-local'].includes(el.type)) {
        e.preventDefault();
        this.focusCell(this.rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1), ci);
      } else if (e.key === 'F2' && this.o.onDblClick) { e.preventDefault(); this.o.onDblClick(row); }
    });
    // keys while a finished row is selected (focus on the table, no cell in edit)
    t.addEventListener('keydown', (e) => {
      if (e.target !== t) return;
      const row = this.finished && this.rows.includes(this.finished) ? this.finished : this.selected();
      if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        if (this.o.readOnly) return;
        this.finished = null;
        this.addRow(true, row ? this.rows.indexOf(row) + 1 : undefined);
      } else if (e.key === 'F2' && row) {
        // back into editing the selected row
        e.preventDefault(); this.finished = null; this.focusCell(this.rows.indexOf(row), this.firstEditable());
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && row) {
        e.preventDefault();
        const r = this.rows[this.rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
        if (r) { this.finished = r; this.select(r); this.table.querySelector(`tbody tr[data-k="${r._k}"]`)?.scrollIntoView({ block: 'nearest' }); }
      } else if (e.key === 'Escape') { this.finished = null; t.blur(); }
    });
    t.addEventListener('focusin', (e) => { if (e.target !== t) this.finished = null; });
  }
}
Grid.all = new Set();
Grid.active = null;

// One resource table with toolbar: Add (Ctrl+I), Delete, Save (Ctrl+S), Export (Ctrl+O)
class TablePanel {
  constructor(o) {
    this.o = { export: ['xlsx'], ...o };
    this.host = typeof o.host === 'string' ? document.querySelector(o.host) : o.host;
    const canEdit = o.canEdit ?? App.can(o.module, true);
    this.canEdit = canEdit;
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.innerHTML = `${o.title ? `<h2 style="margin:0 10px 0 0">${App.esc(o.title)}</h2>` : ''}
      ${canEdit ? `<button data-a="add" title="Add row (Ctrl+I)">${App.icon('plus')}Add</button>
      <button data-a="del" class="danger" title="Delete selected row (Ctrl+D)">${App.icon('trash')}Delete</button>
      <button data-a="save" class="pri" title="Save (Ctrl+S)">${App.icon('save')}Save</button>` : ''}
      <button data-a="reload" class="iconbtn" title="Refresh (Ctrl+R)">${App.icon('refresh')}</button>
      ${this.o.export.map((f, i) => `<button data-a="exp" data-f="${f}" title="Export ${f}${i === 0 ? ' (Ctrl+O)' : ''}">${App.icon(f === 'xlsx' ? 'download' : 'file')}${f}</button>`).join('')}
      <span class="sp"></span><span class="extra"></span>`;
    this.bar = bar;
    this.host.appendChild(bar);
    if (o.extra) (Array.isArray(o.extra) ? o.extra : [o.extra]).forEach((x) => bar.querySelector('.extra').appendChild(x));
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]');
      if (!b) return;
      Grid.active = this;
      ({ add: () => this.add(), del: () => this.del(), save: () => this.save(), reload: () => this.load(true), exp: () => this.exportAs(b.dataset.f) })[b.dataset.a]();
    });
    this.grid = new Grid(this.host, { ...o, readOnly: !canEdit });
    this.grid.panel = this;
    if (!Grid.active) Grid.active = this;
  }

  params() { return { ...(this.o.params ? this.o.params() : {}), ...(this.o.parentKey ? { [this.o.parentKey]: this.o.parent() } : {}) }; }

  async load(ask) {
    if (ask && this.grid.isDirty() && !(await App.confirm('Discard unsaved changes and reload?'))) return;
    try {
      if (this.o.parentKey && !this.o.parent()) { this.grid.setRows([]); return; }
      const rows = await App.api(`/api/r/${this.o.resource}?${App.qs(this.params())}`);
      this.grid.setRows(rows);
      if (this.o.onLoad) this.o.onLoad(rows);
    } catch (e) { App.fail(e); }
  }

  add() { if (this.canEdit) this.grid.addRow(true); }

  async del() {
    if (!this.canEdit) return;
    const n = this.grid.selectedRows().length;
    if (!n) { App.toast('Select a row first (click the row number)'); return; }
    if (await App.confirm(`Delete ${n} selected row(s)? The deletion is stored when you click Save.`)) this.grid.deleteSelected();
  }

  async save() {
    if (!this.canEdit) return false;
    const ch = this.grid.getChanges();
    if (!ch.rows.length && !ch.deleted.length) { App.toast('Nothing to save'); return true; }
    if (this.o.beforeSave) this.o.beforeSave(ch);
    if (this.o.parentKey) ch.parent = this.o.parent();
    try {
      const r = await App.api(`/api/r/${this.o.resource}`, { method: 'PUT', body: ch });
      App.toast(`Saved (${ch.rows.length} changed, ${ch.deleted.length} deleted)`, 'ok');
      await this.load();
      if (this.o.afterSave) this.o.afterSave(r);
      return true;
    } catch (e) { App.fail(e); return false; }
  }

  exportAs(fmt) {
    if (this.grid.isDirty()) App.toast('Note: unsaved changes are not in the export. Save first.');
    const p = { ...this.params(), fmt, title: this.o.exportTitle ? this.o.exportTitle() : '' };
    App.download(`/api/r/${this.o.resource}/export?${App.qs(p)}`);
  }
}

// global shortcuts on the active table
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]')) return;
  const p = Grid.active && Grid.active.host && Grid.active.host.isConnected && !Grid.active.host.closest('.hidden') ? Grid.active : null;
  const k = e.key.toLowerCase();
  if (!['i', 's', 'o', 'r', 'd'].includes(k) || e.shiftKey) return;
  // Ctrl+R / Ctrl+D act on the table only when the page has one; otherwise the browser keeps its own keys
  if (!p && (k === 'r' || k === 'd')) return;
  e.preventDefault();
  if (!p) return;
  if (k === 'r') { document.activeElement?.blur?.(); p.load(true); }
  else if (k === 'd') p.del();
  else if (k === 'i') p.add();
  else if (k === 's') { document.activeElement?.blur?.(); p.save(); }
  else if (k === 'o') p.exportAs((p.o.export || ['xlsx'])[0]);
});
