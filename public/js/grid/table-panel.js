import { App } from '../core/app.js';
import { Grid } from './grid.js';

// One resource table with toolbar: Add (Ctrl+I), Delete, Save (Ctrl+S), Export (Ctrl+O)
export class TablePanel {
  constructor(o) {
    this.o = { export: ['xlsx'], ...o };
    this.host = typeof o.host === 'string' ? document.querySelector(o.host) : o.host;
    const canEdit = o.canEdit ?? App.can(o.module, true);
    this.canEdit = canEdit;
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.innerHTML = `${o.title ? `<h2 class="table-panel-title">${App.esc(o.title)}</h2>` : ''}
      ${
        canEdit
          ? `<button data-a="add" title="Add row (Ctrl+I)">${App.icon('plus')}Add</button>
      ${
        o.orderKey
          ? `<button data-a="before" title="Insert before the first selected row">${App.icon('plus')}Insert before</button>
      <button data-a="after" title="Insert after the last selected row">${App.icon('plus')}Insert after</button>
      <button data-a="up" title="Move selected rows up">${App.icon('up')}Move up</button>
      <button data-a="down" title="Move selected rows down">${App.icon('down')}Move down</button>`
          : ''
      }
      <button data-a="del" class="danger" title="Delete selected row (Ctrl+D)">${App.icon('trash')}Delete</button>
      <button data-a="save" class="pri" title="Save (Ctrl+S)">${App.icon('save')}Save</button>`
          : ''
      }
      <button data-a="reload" class="iconbtn" title="Refresh (Ctrl+R)">${App.icon('refresh')}</button>
      ${this.o.export
        .map(
          (f, i) =>
            `<button data-a="exp" data-f="${f}" title="Export ${f}${i === 0 ? ' (Ctrl+O)' : ''}">${App.icon(
              f === 'xlsx' ? 'download' : 'file',
            )}${f}</button>`,
        )
        .join('')}
      <span class="sp"></span><span class="extra"></span>`;
    this.bar = bar;
    this.host.appendChild(bar);
    if (o.extra) (Array.isArray(o.extra) ? o.extra : [o.extra]).forEach((x) => bar.querySelector('.extra').appendChild(x));
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]');
      if (!b) return;
      Grid.active = this;
      ({
        before: () => this.grid.insertSelected(false),
        after: () => this.grid.insertSelected(true),
        up: () => this.grid.moveSelected(-1),
        down: () => this.grid.moveSelected(1),
        add: () => this.add(),
        del: () => this.del(),
        save: () => this.save(),
        reload: () => this.load(true),
        exp: () => this.exportAs(b.dataset.f),
      })[b.dataset.a]();
    });
    this.grid = new Grid(this.host, { ...o, readOnly: !canEdit });
    this.grid.panel = this;
    if (!Grid.active) Grid.active = this;
  }

  params() {
    return { ...(this.o.params ? this.o.params() : {}), ...(this.o.parentKey ? { [this.o.parentKey]: this.o.parent() } : {}) };
  }

  async load(ask) {
    if (ask && this.grid.isDirty() && !(await App.confirm('Discard unsaved changes and reload?'))) return;
    try {
      if (this.o.parentKey && !this.o.parent()) {
        this.grid.setRows([]);
        return;
      }
      let rows = await App.api(`/api/r/${this.o.resource}?${App.qs(this.params())}`);
      if (this.o.mapRows) rows = this.o.mapRows(rows); // e.g. spread JSON into one cell per item
      this.grid.setRows(rows);
      if (this.o.onLoad) this.o.onLoad(rows);
    } catch (e) {
      App.fail(e);
    }
  }

  add() {
    if (this.canEdit) this.grid.addRow(true);
  }

  async del() {
    if (!this.canEdit) return;
    const n = this.grid.selectedRows().length;
    if (!n) {
      App.toast('Select a row first (click the row number)');
      return;
    }
    if (await App.confirm(`Delete ${n} selected row(s)? The deletion is stored when you click Save.`)) this.grid.deleteSelected();
  }

  async save() {
    if (!this.canEdit) return false;
    const ch = this.grid.getChanges();
    if (this.o.metadata?.isDirty()) ch.metadata = this.o.metadata.changes();
    const gridChanged = ch.rows.length || ch.deleted.length;
    if (!gridChanged && !ch.metadata) {
      App.toast('Nothing to save');
      return true;
    }
    if (this.o.beforeSave) this.o.beforeSave(ch);
    if (this.o.parentKey) ch.parent = this.o.parent();
    try {
      const r = await App.api(`/api/r/${this.o.resource}`, { method: 'PUT', body: ch });
      if (ch.metadata) this.o.metadata.saved(ch.metadata);
      App.toast(gridChanged ? `Saved (${ch.rows.length} changed, ${ch.deleted.length} deleted)` : 'Metadata saved', 'ok');
      if (gridChanged) await this.load();
      if (this.o.afterSave) this.o.afterSave(r);
      return true;
    } catch (e) {
      App.fail(e);
      return false;
    }
  }

  exportAs(fmt) {
    if (this.grid.isDirty() || this.o.metadata?.isDirty()) App.toast('Note: unsaved changes are not in the export. Save first.');
    const p = { ...this.params(), fmt, title: this.o.exportTitle ? this.o.exportTitle() : '' };
    App.download(`/api/r/${this.o.resource}/export?${App.qs(p)}`);
  }
}
