import { App } from '../core/app.js';
import { TablePanel } from '../grid/table-panel.js';

export function createTransactions({ lk, selection, shipLabel, profits }) {
  // transactions
  const open = (r) => {
    if (r.id) location.href = `/transaction.html?id=${r.id}`;
    else App.toast('Save the transaction first');
  };
  const openBtn = Object.assign(document.createElement('button'), {
    innerHTML: `${App.icon('folder')}Open`,
    onclick: () => {
      const r = p.grid.selected();
      if (r) open(r);
      else App.toast('Select a transaction');
    },
  });

  // next free sailing number of a ship in the selected year, e.g. 2026-03
  function nextSailingNo(shipId) {
    const n = p.grid.rows.filter((r) => Number(r.ship_id) === shipId).length + 1;
    return `${selection.year}-${String(n).padStart(2, '0')}`;
  }

  const p = new TablePanel({
    host: '#tbl',
    resource: 'transactions',
    module: 'sailing',
    extra: openBtn,
    params: () => ({ ship_id: selection.ship || '', year: selection.year }),
    exportTitle: () => `Sailing transactions – ${shipLabel()} ${selection.year}`,
    newRow: () => {
      const shipId = selection.ship || lk.ships[0]?.id;
      return { ship_id: shipId, year: selection.year, status: 'planned', sailing_no: nextSailingNo(shipId) };
    },
    onDblClick: open,
    onLoad: () => profits().catch(() => {}),
    afterSave: () => profits().catch(() => {}),
    columns: [
      { key: 'ship_id', title: 'Ship', type: 'select', width: 120, options: lk.ships.map((s) => ({ v: s.id, l: s.name })) },
      { key: 'sailing_no', title: 'Sailing no.', width: 110 },
      { key: 'year', title: 'Year', type: 'int', width: 60, group: false },
      { key: 'status', title: 'Status', type: 'select', options: ['planned', 'sailing', 'finished'].map((v) => ({ v, l: v })) },
      { key: 'begin_date', title: 'Begin', type: 'date' },
      { key: 'end_date', title: 'End', type: 'date' },
      { key: 'origin', title: 'From', width: 120 },
      { key: 'destination', title: 'To', width: 120 },
      { key: 'cargo', title: 'Cargo', width: 120 },
      { key: 'note', title: 'Note', width: 180 },
      { key: '_open', title: '', type: 'readonly', render: (r) => (r.id ? `<a href="/transaction.html?id=${r.id}">open →</a>` : '') },
    ],
  });

  return p;
}
