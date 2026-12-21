export function bindGridEvents(grid) {
  const t = grid.table;
  const change = (e) => {
    const el = e.target;
    if (!el.matches('input,select') || el.matches('.row-selector')) return;
    const row = grid.rowOf(el);
    const ci = [...el.closest('tr').children].indexOf(el.closest('td')) - 1;
    const c = grid.columns[ci];
    if (!row || !c) return;
    let v = c.type === 'check' ? (el.checked ? 1 : 0) : el.value;
    if (el.dataset.num) v = String(v).replace(/[,\s]/g, '');
    if (c.type === 'datetime' && v) v = v.replace('T', ' ');
    if (c.type === 'select' && v !== '') {
      const o = grid.options(c, row).find((x) => String(x.v) === v);
      if (o) v = o.v;
    }
    if (v === '' && c.type !== 'text') v = null;
    row[c.key] = v;
    if (row._st === '') row._st = 'dirty';
    grid.updateRowState(row);
    if (grid.o.onChange) grid.o.onChange(row, c.key);
    grid.renderFoot();
  };
  t.addEventListener('input', change);
  t.addEventListener('input', (e) => grid.suggestions.suggestInput(e.target));
  // the suggestion list takes ↓ ↑ Enter Esc before the cell navigation below
  t.addEventListener('keydown', (e) => grid.suggestions.suggestKey(e), true);
  t.addEventListener('focusout', () =>
    setTimeout(() => {
      if (!grid.table.contains(document.activeElement)) grid.suggestions.closeSuggest();
    }, 150),
  );
  grid.wrap.addEventListener('scroll', () => grid.suggestions.closeSuggest());
  t.addEventListener('change', (e) => {
    if (e.target.matches('select,input[type=checkbox],input[type=date],input[type=time],input[type=datetime-local]')) change(e);
  });
  // number cells: raw value while editing, formatted value afterwards
  t.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!el.dataset || !el.dataset.num) return;
    const r = grid.rowOf(el),
      c = grid.columns[[...el.closest('tr').children].indexOf(el.closest('td')) - 1];
    if (r && c) {
      el.value = grid.numRaw(r[c.key]);
      el.select();
    }
  });
  t.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!el.dataset || !el.dataset.num) return;
    const r = grid.rowOf(el),
      c = grid.columns[[...el.closest('tr').children].indexOf(el.closest('td')) - 1];
    if (r && c) el.value = grid.numText(c, r[c.key]);
  });
  t.addEventListener('beforeinput', (e) => {
    const el = e.target;
    if (!el.dataset || !el.dataset.num || !e.data) return;
    const ok = el.dataset.num === 'int' ? /^[0-9,\s-]+$/ : /^[0-9.,\s-]+$/;
    if (!ok.test(e.data)) e.preventDefault();
  });
  t.addEventListener('focusin', (e) => {
    const r = grid.rowOf(e.target);
    if (r && !e.target.matches('.row-selector') && !grid.sel.has(r._k)) grid.select(r);
    grid.activate();
  });
  t.addEventListener('click', (e) => {
    const r = grid.rowOf(e.target);
    grid.activate();
    if (e.target.matches('.row-selector')) {
      if (r) grid.select(r, true);
      else {
        grid.sel = new Set(e.target.checked ? grid.rows.map((row) => row._k) : []);
        grid.syncSelection();
        grid.selectionChanged(null);
      }
      return;
    }
    if (r && e.target.closest('td.rn')) grid.select(r, e.ctrlKey || e.metaKey);
    else if (r && !e.target.matches('input,select')) grid.select(r);
    if (r && e.target.closest('td') && !e.target.matches('input,select') && grid.o.onCellClick) {
      const ci = [...e.target.closest('tr').children].indexOf(e.target.closest('td')) - 1;
      grid.o.onCellClick(r, grid.columns[ci]);
    }
  });
  t.addEventListener('dblclick', (e) => {
    const r = grid.rowOf(e.target);
    if (r && grid.o.onDblClick && (e.target.closest('td.rn') || !e.target.matches('input,select'))) grid.o.onDblClick(r);
  });
  t.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el.matches('input,select') || el.matches('.row-selector')) return;
    const row = grid.rowOf(el);
    const ci = [...el.closest('tr').children].indexOf(el.closest('td')) - 1;
    if (e.key === 'Tab' || (e.key === 'Enter' && !e.ctrlKey && !e.altKey)) {
      e.preventDefault();
      if (el.tagName === 'INPUT' && el.type !== 'checkbox') change({ target: el });
      const ed = grid.columns.map((c, i) => (grid.editable(c) ? i : -1)).filter((i) => i >= 0);
      // Enter on the last cell finishes editing; the following Enter advances to the next row.
      if (e.key === 'Enter' && !e.shiftKey && ci === ed[ed.length - 1]) {
        grid.finishRow(row);
        return;
      }
      grid.move(row, ci, e.shiftKey ? -1 : 1);
    } else if (
      (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
      !e.altKey &&
      el.tagName === 'INPUT' &&
      !['date', 'time', 'datetime-local'].includes(el.type)
    ) {
      e.preventDefault();
      grid.focusCell(grid.rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1), ci);
    } else if (e.key === 'F2' && grid.o.onDblClick) {
      e.preventDefault();
      grid.o.onDblClick(row);
    }
  });
  // keys while a finished row is selected (focus on the table, no cell in edit)
  t.addEventListener('keydown', (e) => {
    if (e.target !== t) return;
    const row = grid.finished && grid.rows.includes(grid.finished) ? grid.finished : grid.selected();
    if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      if (grid.o.readOnly) return;
      grid.finished = null;
      const next = row ? grid.rows.indexOf(row) + 1 : grid.rows.length;
      if (next < grid.rows.length) grid.focusCell(next, grid.firstEditable());
      else grid.addRow();
    } else if (e.key === 'F2' && row) {
      // back into editing the selected row
      e.preventDefault();
      grid.finished = null;
      grid.focusCell(grid.rows.indexOf(row), grid.firstEditable());
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && row) {
      e.preventDefault();
      const r = grid.rows[grid.rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (r) {
        grid.finished = r;
        grid.select(r);
        grid.table.querySelector(`tbody tr[data-k="${r._k}"]`)?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Escape') {
      grid.finished = null;
      t.blur();
    }
  });
  t.addEventListener('focusin', (e) => {
    if (e.target !== t) grid.finished = null;
  });
}
