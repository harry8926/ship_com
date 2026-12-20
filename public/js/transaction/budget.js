import { TablePanel } from '../grid/table-panel.js';

export function createBudget({ parent, metadata, t, sel, lk }) {
  // budget
  const budget = new TablePanel({
    host: '#tab-budget',
    resource: 'transaction_budget',
    orderKey: 'sort_order',
    module: 'sailing',
    parentKey: 'transaction_id',
    parent,
    metadata,
    sumSelection: true,
    rowCheckboxes: true,
    exportTitle: () => `Budget ${t.ship_name} ${t.sailing_no}`,
    columns: [
      {
        key: 'direction',
        title: 'Income / expense',
        type: 'select',
        options: [
          { v: 'in', l: 'income' },
          { v: 'out', l: 'expense' },
        ],
        width: 100,
      },
      { key: 'subject_id', title: 'Subject', type: 'select', options: sel(lk.subject), width: 130 },
      { key: 'item', title: 'Budget item', width: 200 },
      { key: 'planned_amount', title: 'Planned amount', type: 'number', sum: true, width: 130 },
      { key: 'note', title: 'Note', width: 200 },
    ],
    newRow: () => ({ direction: 'out' }),
  });

  return budget;
}
