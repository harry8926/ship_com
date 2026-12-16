// Goods & categories: the goods catalogue (name, standard, unit, price) and the categories that classify it.
// Goods typed on the Materials and Sailing pages are added automatically, uncategorised.
/* global App, TablePanel, Grid */
(async () => {
  await App.init('goods');
  const canEdit = App.can('goods', true);
  const E = App.esc;
  const m = document.getElementById('main');

  // category filter of the goods table: '' = all, 'none' = uncategorised, or a category id
  let filter = '';
  let search = '';
  let cats = [];

  m.innerHTML = `
    <h1>Goods &amp; categories</h1>
    <div class="grid2" style="grid-template-columns: minmax(380px, 1fr) minmax(0, 2fr); align-items: start">
      <div class="card">
        <div id="cats"></div>
        <p class="muted">Click a category to see its goods. Deleting a category leaves its goods uncategorised.</p>
      </div>
      <div class="card">
        <div class="bar" style="margin-bottom: 6px">
          <label>Category <select id="flt"></select></label>
          <label>Search <input id="q" placeholder="name, standard, unit…" size="18"></label>
          <span class="sp"></span>
          ${
            canEdit
              ? `<label>Move to <select id="mvTo"></select></label>
                 <button id="mv">${App.icon('goods')}Move</button>`
              : ''
          }
        </div>
        <div id="goods"></div>
        <p class="muted">
          Goods typed on the Materials and Sailing pages are added here automatically (uncategorised).
          Choose a category in the Category column, or select rows (click the row number, Ctrl+click for more) and use “Move”.
          The name, standard, unit and price are suggested when a good’s name is typed on those pages.
        </p>
      </div>
    </div>`;

  const fltEl = m.querySelector('#flt');
  const mvEl = m.querySelector('#mvTo');

  // ------------------------------------------------------------ drop-downs that list the categories
  function fillSelects() {
    const total = cats.reduce((a, c) => a + (c.goods_count || 0), 0);
    const opt = (v, l) => `<option value="${v}"${String(v) === String(filter) ? ' selected' : ''}>${E(l)}</option>`;
    fltEl.innerHTML =
      opt('', 'All goods') +
      opt('none', 'Uncategorised') +
      cats.map((c) => opt(c.id, `${c.name} (${c.goods_count || 0})`)).join('');
    if (mvEl) {
      mvEl.innerHTML =
        cats.map((c) => `<option value="${c.id}">${E(c.name)}</option>`).join('') + '<option value="">– no category –</option>';
    }
    m.querySelector('#cats h2').textContent = `Categories (${total} classified)`;
  }

  // ------------------------------------------------------------ categories
  const catPanel = new TablePanel({
    host: '#cats',
    resource: 'goods_categories',
    module: 'goods',
    title: 'Categories',
    exportTitle: () => 'Goods categories',
    newRow: () => ({ sort_order: (cats.length ? Math.max(...cats.map((c) => c.sort_order || 0)) : 0) + 1 }),
    onLoad: (rows) => {
      cats = rows;
      fillSelects();
      goodsPanel.grid.render();
    },
    afterSave: () => goodsPanel.load(),
    onSelect: (r) => {
      if (r && r.id && String(filter) !== String(r.id)) setFilter(r.id);
    },
    columns: [
      { key: 'name', title: 'Category', width: 150 },
      { key: 'sort_order', title: 'Order', type: 'int', width: 50 },
      { key: 'goods_count', title: 'Goods', type: 'readonly', width: 50, render: (r) => `<div class="ro num">${r.goods_count || 0}</div>` },
      { key: 'note', title: 'Note', width: 90 },
    ],
  });

  // ------------------------------------------------------------ goods
  const goodsPanel = new TablePanel({
    host: '#goods',
    resource: 'goods',
    module: 'goods',
    title: 'Goods',
    params: () => ({
      category_id: filter && filter !== 'none' ? filter : '',
      uncategorised: filter === 'none' ? 1 : '',
      q: search,
    }),
    exportTitle: () => {
      const c = cats.find((x) => String(x.id) === String(filter));
      return `Goods${c ? ' – ' + c.name : filter === 'none' ? ' – uncategorised' : ''}`;
    },
    newRow: () => ({ category_id: filter && filter !== 'none' ? Number(filter) : null }),
    // after saving, the counts of the categories change
    afterSave: () => catPanel.load(),
    columns: [
      { key: 'category_id', title: 'Category', type: 'select', width: 140, options: () => cats.map((c) => ({ v: c.id, l: c.name })) },
      { key: 'name', title: 'Name', width: 180 },
      { key: 'standard', title: 'Standard', width: 110 },
      { key: 'unit', title: 'Unit', width: 55 },
      { key: 'price', title: 'Price', type: 'number', width: 100 },
      { key: 'note', title: 'Note', width: 160 },
    ],
  });

  // focus decides which table Ctrl+I / Ctrl+S act on
  [catPanel, goodsPanel].forEach((p) => p.host.addEventListener('focusin', () => (Grid.active = p)));
  Grid.active = goodsPanel;

  async function setFilter(v) {
    if (goodsPanel.grid.isDirty() && !(await App.confirm('Discard unsaved changes of the goods?'))) {
      fltEl.value = filter;
      return;
    }
    filter = v;
    fltEl.value = String(v);
    goodsPanel.load();
  }

  fltEl.onchange = () => setFilter(fltEl.value);

  let qTimer;
  m.querySelector('#q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      search = e.target.value.trim();
      goodsPanel.load(true);
    }, 300);
  });

  // classify the selected goods at once
  if (canEdit) {
    m.querySelector('#mv').onclick = async () => {
      const rows = goodsPanel.grid.selectedRows();
      if (!rows.length) {
        App.toast('Select goods first (click the row number, Ctrl+click for more)');
        return;
      }
      const to = mvEl.value ? Number(mvEl.value) : null;
      rows.forEach((r) => goodsPanel.grid.setValue(r, 'category_id', to));
      await goodsPanel.save();
    };
  }

  await catPanel.load();
  goodsPanel.load();
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
