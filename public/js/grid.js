// Spreadsheet-like grid with keyboard navigation, plus TablePanel (toolbar + load/save/export for one resource).
/* global App */
class Grid {
  // columns: [{key, title, type: text|number|int|date|datetime|select|check|readonly|image, width, options, decimals, trimZeros, sum, readOnly, render,
  //            suggest}]
  // suggest (text cells): { search: async (text, row) => items, item: (it) => html, pick: (it, row) => ({ key: value, ... }) }
  //   shows a list under the cell while typing; ↓ ↑ choose, Enter or click fills the row, Esc closes. See Grid.goods().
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
    this.finished = null;         // row whose last cell was confirmed with Enter
    this.wrap.appendChild(this.table);
    this.host.appendChild(this.wrap);
    this.bind();
    this.render();
  }

  static anyDirty() { return [...Grid.all].some((g) => g.host.isConnected && (g.isDirty() || g.o.metadata?.isDirty())); }

  editable(c) { return !this.o.readOnly && !c.readOnly && !['readonly', 'image'].includes(c.type); }
  options(c, row) { return typeof c.options === 'function' ? c.options(row) : c.options || []; }

  setRows(rows) {
    this.rows = rows.map((r) => ({ ...r, _k: ++this.seq, _st: '' }));
    this.deleted = [];
    this.sel.clear();
    this.render();
  }

  isDirty() { return this.deleted.length > 0 || this.rows.some((r) => r._st || r._orderChanged); }

  getChanges() {
    const strip = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_') && !k.endsWith('__label')));
    // Moving a saved row only needs to update its position.
    const key = this.o.orderKey;
    const rows = this.rows.filter((r) => r._st || r._orderChanged)
      .map((r) => r._st ? strip(r) : { id: r.id, [key]: r[key] });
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
    if (!selected.length) { App.toast('Select a row first'); return; }
    const anchor = after ? selected[selected.length - 1] : selected[0];
    this.addRow(true, this.rows.indexOf(anchor) + (after ? 1 : 0));
  }

  moveSelected(step) {
    if (!this.sel.size) { App.toast('Select a row first'); return; }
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

  // Numbers are shown formatted (1 234.50) and edited raw (1234.5).
  formatNumber(c, value, keepPrecision = false) {
    const integer = c.type === 'int';
    const decimals = integer ? 0 : c.decimals ?? 2;
    return App.fmt(value, c.trimZeros ? 0 : decimals, {
      maxDecimals: keepPrecision && !integer ? Math.max(decimals, 6) : decimals,
      useGrouping: c.group !== false,
    });
  }
  numText(c, v) {
    const raw = this.numRaw(v);
    return this.formatNumber(c, raw, true) || raw;
  }
  numRaw(v) {
    if (v === null || v === undefined || v === '') return '';
    const n = Number(String(v).replace(/[,\s]/g, ''));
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
    if (c.type === 'image') return v ? `<img class="thumb" src="/uploads/${App.esc(v)}" alt="" loading="lazy" onerror="this.classList.add('invisible')">` : '';
    if (c.type === 'number') return this.formatNumber(c, v);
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
    this.closeSuggest();
    const cols = this.columns;
    const selector = (label) => this.o.rowCheckboxes ? `<input type="checkbox" class="row-selector" aria-label="${label}">` : '';
    const head = `<thead><tr><th class="rn">${selector('Select all rows')}#</th>${cols.map((c) => `<th${c.width ? ` class="sized-column" style="--column-width:${c.width}px"` : ''}${c.tip ? ` title="${App.esc(c.tip)}"` : ''}>${App.esc(c.title)}</th>`).join('')}</tr></thead>`;
    const body = this.rows.map((r, i) => `<tr data-k="${r._k}" class="${r._st || (r._orderChanged ? 'dirty' : '')}${this.sel.has(r._k) ? ' sel' : ''} ${this.o.rowClass ? this.o.rowClass(r) || '' : ''}">
      <td class="rn">${selector('Select row ' + (i + 1))}${i + 1}</td>${cols.map((c) => `<td>${this.cellHtml(c, r)}</td>`).join('')}</tr>`).join('');
    this.table.innerHTML = `${head}<tbody>${body}</tbody><tfoot></tfoot>`;
    if (this.o.rowCheckboxes) this.syncSelection();
    App.dateFields(this.table);
    this.renderFoot();
  }

  footerRows() {
    return this.o.sumSelection && this.sel.size ? this.selectedRows() : this.rows;
  }

  sums(rows = this.rows) {
    const s = {};
    this.columns.filter((c) => c.sum).forEach((c) => { s[c.key] = rows.reduce((a, r) => a + (Number(this.numRaw(r[c.key])) || 0), 0); });
    return s;
  }

  renderFoot() {
    const foot = this.table.querySelector('tfoot');
    if (!this.columns.some((c) => c.sum)) { foot.innerHTML = this.rows.length ? '' : `<tr><td colspan="${this.columns.length + 1}" class="muted">No rows</td></tr>`; return; }
    const rows = this.footerRows();
    const s = this.sums(rows);
    const count = rows === this.rows ? `${rows.length} rows` : `${rows.length}/${this.rows.length}`;
    foot.innerHTML = `<tr><td class="rn">Σ</td>${this.columns.map((c, i) => `<td class="num">${c.sum ? this.formatNumber(c, s[c.key])
      : i === 0 ? `<span class="muted">${count}</span>` : ''}</td>`).join('')}</tr>`;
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

  // ------------------------------------------------------------ suggestions under a text cell
  suggestInput(el) {
    if (!el.matches || !el.matches('input')) return;
    const row = this.rowOf(el);
    const ci = [...el.closest('tr').children].indexOf(el.closest('td')) - 1;
    const c = this.columns[ci];
    if (!row || !c || !c.suggest) return;
    const text = el.value.trim();
    clearTimeout(this.sgTimer);
    if (!text) { this.closeSuggest(); return; }
    const ask = (this.sgAsk = (this.sgAsk || 0) + 1);
    this.sgTimer = setTimeout(async () => {
      let items = [];
      try { items = await c.suggest.search(text, row); } catch { items = []; }
      // a newer request or another cell won meanwhile
      if (ask !== this.sgAsk || document.activeElement !== el) return;
      this.showSuggest(el, row, ci, items);
    }, 180);
  }

  showSuggest(el, row, ci, items) {
    if (!items.length) { this.closeSuggest(); return; }
    let box = this.sg && this.sg.box;
    if (!box) {
      box = document.createElement('div');
      box.className = 'gsug';
      // keep the focus in the cell while clicking an item
      box.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const it = e.target.closest('[data-i]');
        if (it) this.pickSuggest(Number(it.dataset.i));
      });
      document.body.appendChild(box);
    }
    const c = this.columns[ci];
    this.sg = { box, el, row, ci, items, hi: -1 };
    box.innerHTML = items.map((it, i) => `<div class="it" data-i="${i}">${c.suggest.item(it)}</div>`).join('')
      + '<div class="hint">↓ ↑ choose · Enter fill · Esc close</div>';
    const r = el.getBoundingClientRect();
    box.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - 440))}px`;
    box.style.minWidth = `${Math.max(r.width, 340)}px`;
    // below the cell, or above it when there is no room
    const below = window.innerHeight - r.bottom;
    box.style.top = '';
    box.style.bottom = '';
    if (below < 340 && r.top > below) box.style.bottom = `${window.innerHeight - r.top + 2}px`;
    else box.style.top = `${r.bottom + 2}px`;
  }

  closeSuggest() {
    clearTimeout(this.sgTimer);
    this.sgAsk = (this.sgAsk || 0) + 1;
    if (this.sg) { this.sg.box.remove(); this.sg = null; }
  }

  suggestKey(e) {
    const sg = this.sg;
    if (!sg || e.target !== sg.el) return;
    const n = sg.items.length;
    const mark = () => sg.box.querySelectorAll('.it').forEach((d, i) => d.classList.toggle('on', i === sg.hi));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      sg.hi = e.key === 'ArrowDown' ? (sg.hi + 1) % n : (sg.hi - 1 + n) % n;
      mark();
    } else if (e.key === 'Enter' && sg.hi >= 0) {
      this.pickSuggest(sg.hi, true);
    } else if (e.key === 'Escape') {
      this.closeSuggest();
    } else {
      // Tab, or Enter without a chosen item: keep the typed text
      if (e.key === 'Tab' || e.key === 'Enter') this.closeSuggest();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  // fill the row from the chosen item; with next, go on to the first cell that was not filled
  pickSuggest(i, next) {
    const sg = this.sg;
    if (!sg || !sg.items[i]) return;
    const { row, ci, el } = sg;
    const c = this.columns[ci];
    const values = c.suggest.pick(sg.items[i], row);
    this.closeSuggest();
    Object.entries(values).forEach(([k, v]) => this.setValue(row, k, v));
    // setValue does not touch the focused input
    el.value = this.inputValue(c, values[c.key] ?? row[c.key]);
    // computed values (quantity × price = cash) follow
    if (this.o.onChange) Object.keys(values).forEach((k) => this.o.onChange(row, k));
    this.renderFoot();
    if (next) {
      const ri = this.rows.indexOf(row);
      const to = this.columns.findIndex((col, j) => j > ci && this.editable(col) && !(col.key in values));
      if (to >= 0) this.focusCell(ri, to);
      else this.move(row, ci, 1);
    }
  }

  bind() {
    const t = this.table;
    const change = (e) => {
      const el = e.target;
      if (!el.matches('input,select') || el.matches('.row-selector')) return;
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
    t.addEventListener('input', (e) => this.suggestInput(e.target));
    // the suggestion list takes ↓ ↑ Enter Esc before the cell navigation below
    t.addEventListener('keydown', (e) => this.suggestKey(e), true);
    t.addEventListener('focusout', () => setTimeout(() => { if (!this.table.contains(document.activeElement)) this.closeSuggest(); }, 150));
    this.wrap.addEventListener('scroll', () => this.closeSuggest());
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
    t.addEventListener('focusin', (e) => { const r = this.rowOf(e.target); if (r && !e.target.matches('.row-selector') && !this.sel.has(r._k)) this.select(r); Grid.active = this.panel || Grid.active; });
    t.addEventListener('click', (e) => {
      const r = this.rowOf(e.target);
      Grid.active = this.panel || Grid.active;
      if (e.target.matches('.row-selector')) {
        if (r) this.select(r, true);
        else {
          this.sel = new Set(e.target.checked ? this.rows.map((row) => row._k) : []);
          this.syncSelection();
          this.selectionChanged(null);
        }
        return;
      }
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
      if (!el.matches('input,select') || el.matches('.row-selector')) return;
      const row = this.rowOf(el);
      const ci = [...el.closest('tr').children].indexOf(el.closest('td')) - 1;
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.ctrlKey && !e.altKey)) {
        e.preventDefault();
        if (el.tagName === 'INPUT' && el.type !== 'checkbox') change({ target: el });
        const ed = this.columns.map((c, i) => (this.editable(c) ? i : -1)).filter((i) => i >= 0);
        // Enter on the last cell finishes editing; the following Enter advances to the next row.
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
        const next = row ? this.rows.indexOf(row) + 1 : this.rows.length;
        if (next < this.rows.length) this.focusCell(next, this.firstEditable());
        else this.addRow();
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

// suggestions from the goods catalogue for a goods-name column (5 most similar by name, standard or price).
// keys: the row's columns to fill, e.g. { name: 'material', standard: 'standard', unit: 'unit', price: 'price' }
Grid.goods = (keys) => ({
  search: (text) => App.api('/api/goods/search?' + App.qs({ q: text, limit: 5 })),
  item: (g) => `<div class="nm"><b>${App.esc(g.name)}</b>${g.category ? `<span class="cat">${App.esc(g.category)}</span>` : ''}</div>
    <div class="dt"><span>${g.standard ? App.esc(g.standard) : '<i>no standard</i>'}</span><span>${App.esc(g.unit || '–')}</span>
    <span class="pr">${g.price === null || g.price === undefined ? '–' : App.fmt(g.price)}</span></div>`,
  pick: (g) => {
    const v = { [keys.name]: g.name };
    if (keys.standard) v[keys.standard] = g.standard ?? null;
    if (keys.unit) v[keys.unit] = g.unit ?? null;
    if (keys.price) v[keys.price] = g.price ?? null;
    return v;
  },
});

// One resource table with toolbar: Add (Ctrl+I), Delete, Save (Ctrl+S), Export (Ctrl+O)
class TablePanel {
  constructor(o) {
    this.o = { export: ['xlsx'], ...o };
    this.host = typeof o.host === 'string' ? document.querySelector(o.host) : o.host;
    const canEdit = o.canEdit ?? App.can(o.module, true);
    this.canEdit = canEdit;
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.innerHTML = `${o.title ? `<h2 class="table-panel-title">${App.esc(o.title)}</h2>` : ''}
      ${canEdit ? `<button data-a="add" title="Add row (Ctrl+I)">${App.icon('plus')}Add</button>
      ${o.orderKey ? `<button data-a="before" title="Insert before the first selected row">${App.icon('plus')}Insert before</button>
      <button data-a="after" title="Insert after the last selected row">${App.icon('plus')}Insert after</button>
      <button data-a="up" title="Move selected rows up">${App.icon('up')}Move up</button>
      <button data-a="down" title="Move selected rows down">${App.icon('down')}Move down</button>` : ''}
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
      ({
        before: () => this.grid.insertSelected(false), after: () => this.grid.insertSelected(true),
        up: () => this.grid.moveSelected(-1), down: () => this.grid.moveSelected(1),
        add: () => this.add(), del: () => this.del(), save: () => this.save(), reload: () => this.load(true), exp: () => this.exportAs(b.dataset.f) })[b.dataset.a]();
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
      let rows = await App.api(`/api/r/${this.o.resource}?${App.qs(this.params())}`);
      if (this.o.mapRows) rows = this.o.mapRows(rows); // e.g. spread JSON into one cell per item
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
    if (this.o.metadata?.isDirty()) ch.metadata = this.o.metadata.changes();
    const gridChanged = ch.rows.length || ch.deleted.length;
    if (!gridChanged && !ch.metadata) { App.toast('Nothing to save'); return true; }
    if (this.o.beforeSave) this.o.beforeSave(ch);
    if (this.o.parentKey) ch.parent = this.o.parent();
    try {
      const r = await App.api(`/api/r/${this.o.resource}`, { method: 'PUT', body: ch });
      if (ch.metadata) this.o.metadata.saved(ch.metadata);
      App.toast(gridChanged ? `Saved (${ch.rows.length} changed, ${ch.deleted.length} deleted)` : 'Metadata saved', 'ok');
      if (gridChanged) await this.load();
      if (this.o.afterSave) this.o.afterSave(r);
      return true;
    } catch (e) { App.fail(e); return false; }
  }

  exportAs(fmt) {
    if (this.grid.isDirty() || this.o.metadata?.isDirty()) App.toast('Note: unsaved changes are not in the export. Save first.');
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
