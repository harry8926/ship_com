import { App } from '../core/app.js';

export class GridSuggestions {
  constructor(grid) {
    this.grid = grid;
  }
  // suggestions under a text cell
  suggestInput(el) {
    if (!el.matches || !el.matches('input')) return;
    const row = this.grid.rowOf(el);
    const ci = [...el.closest('tr').children].indexOf(el.closest('td')) - 1;
    const c = this.grid.columns[ci];
    if (!row || !c || !c.suggest) return;
    const text = el.value.trim();
    clearTimeout(this.sgTimer);
    if (!text) {
      this.closeSuggest();
      return;
    }
    const ask = (this.sgAsk = (this.sgAsk || 0) + 1);
    this.sgTimer = setTimeout(async () => {
      let items = [];
      try {
        items = await c.suggest.search(text, row);
      } catch {
        items = [];
      }
      // a newer request or another cell won meanwhile
      if (ask !== this.sgAsk || document.activeElement !== el) return;
      this.showSuggest(el, row, ci, items);
    }, 180);
  }

  showSuggest(el, row, ci, items) {
    if (!items.length) {
      this.closeSuggest();
      return;
    }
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
    const c = this.grid.columns[ci];
    this.sg = { box, el, row, ci, items, hi: -1 };
    box.innerHTML =
      items.map((it, i) => `<div class="it" data-i="${i}">${c.suggest.item(it)}</div>`).join('') +
      '<div class="hint">↓ ↑ choose · Enter fill · Esc close</div>';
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
    if (this.sg) {
      this.sg.box.remove();
      this.sg = null;
    }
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
    const c = this.grid.columns[ci];
    const values = c.suggest.pick(sg.items[i], row);
    this.closeSuggest();
    Object.entries(values).forEach(([k, v]) => this.grid.setValue(row, k, v));
    // setValue does not touch the focused input
    el.value = this.grid.inputValue(c, values[c.key] ?? row[c.key]);
    // computed values (quantity × price = cash) follow
    if (this.grid.o.onChange) Object.keys(values).forEach((k) => this.grid.o.onChange(row, k));
    this.grid.renderFoot();
    if (next) {
      const ri = this.grid.rows.indexOf(row);
      const to = this.grid.columns.findIndex((col, j) => j > ci && this.grid.editable(col) && !(col.key in values));
      if (to >= 0) this.grid.focusCell(ri, to);
      else this.grid.move(row, ci, 1);
    }
  }
}

// suggestions from the goods catalogue for a goods-name column (5 most similar by name, standard or price).
// keys: the row's columns to fill, e.g. { name: 'material', standard: 'standard', unit: 'unit', price: 'price' }
export const goods = (keys) => ({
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
