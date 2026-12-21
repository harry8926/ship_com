import { App } from '../core/app.js';

export class GridCells {
  editable(c) {
    return !this.o.readOnly && !c.readOnly && !['readonly', 'image'].includes(c.type);
  }
  options(c, row) {
    return typeof c.options === 'function' ? c.options(row) : c.options || [];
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
    if (c.type === 'image')
      return v ? `<img class="thumb" src="/uploads/${App.esc(v)}" alt="" loading="lazy" onerror="this.classList.add('invisible')">` : '';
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
        return `<select><option value=""></option>${
          known ? '' : `<option value="${App.esc(v)}" selected>${App.esc(row[c.key + '__label'] ?? v)}</option>`
        }${opts
          .map((o) => `<option value="${App.esc(o.v)}"${String(o.v) === String(v) ? ' selected' : ''}>${App.esc(o.l)}</option>`)
          .join('')}</select>`;
      }
      case 'check':
        return `<input type="checkbox"${v && Number(v) ? ' checked' : ''}>`;
      case 'date':
        return `<input type="date" value="${App.esc(this.inputValue(c, v))}">`;
      case 'time':
        return `<input type="time" step="1" aria-label="${App.esc(c.title)}" value="${App.esc(v ?? '')}">`;
      case 'datetime':
        return `<input type="datetime-local" value="${App.esc(this.inputValue(c, v))}">`;
      case 'number':
      case 'int':
        return `<input class="num" inputmode="${c.type === 'int' ? 'numeric' : 'decimal'}" data-num="${c.type}" value="${App.esc(
          this.inputValue(c, v),
        )}">`;
      default:
        return `<input value="${App.esc(this.inputValue(c, v))}">`;
    }
  }

  render() {
    this.suggestions.closeSuggest();
    const cols = this.columns;
    const selector = (label) => (this.o.rowCheckboxes ? `<input type="checkbox" class="row-selector" aria-label="${label}">` : '');
    const head = `<thead><tr><th class="rn">${selector('Select all rows')}#</th>${cols
      .map(
        (c) =>
          `<th${c.width ? ` class="sized-column" style="--column-width:${c.width}px"` : ''}${
            c.tip ? ` title="${App.esc(c.tip)}"` : ''
          }>${App.esc(c.title)}</th>`,
      )
      .join('')}</tr></thead>`;
    const body = this.rows
      .map(
        (r, i) => `<tr data-k="${r._k}" class="${r._st || (r._orderChanged ? 'dirty' : '')}${this.sel.has(r._k) ? ' sel' : ''} ${
          this.o.rowClass ? this.o.rowClass(r) || '' : ''
        }">
      <td class="rn">${selector('Select row ' + (i + 1))}${i + 1}</td>${cols.map((c) => `<td>${this.cellHtml(c, r)}</td>`).join('')}</tr>`,
      )
      .join('');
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
    this.columns
      .filter((c) => c.sum)
      .forEach((c) => {
        s[c.key] = rows.reduce((a, r) => a + (Number(this.numRaw(r[c.key])) || 0), 0);
      });
    return s;
  }

  renderFoot() {
    const foot = this.table.querySelector('tfoot');
    if (!this.columns.some((c) => c.sum)) {
      foot.innerHTML = this.rows.length ? '' : `<tr><td colspan="${this.columns.length + 1}" class="muted">No rows</td></tr>`;
      return;
    }
    const rows = this.footerRows();
    const s = this.sums(rows);
    const count = rows === this.rows ? `${rows.length} rows` : `${rows.length}/${this.rows.length}`;
    foot.innerHTML = `<tr><td class="rn">Σ</td>${this.columns
      .map(
        (c, i) => `<td class="num">${c.sum ? this.formatNumber(c, s[c.key]) : i === 0 ? `<span class="muted">${count}</span>` : ''}</td>`,
      )
      .join('')}</tr>`;
  }
}
