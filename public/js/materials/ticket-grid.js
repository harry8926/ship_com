import { Grid } from '../grid/grid.js';
import { Util } from '../core/util.js';

export function ticketGrid(host, canEdit, metadata) {
  const grid = new Grid(host, {
    metadata,
    readOnly: !canEdit,
    rowCheckboxes: canEdit,
    columns: [
      { key: 'material', title: 'Goods name', width: 180, suggest: Grid.goods({ name: 'material', standard: 'standard', unit: 'unit', price: 'price' }) },
      { key: 'standard', title: 'Standard', width: 120 },
      { key: 'unit', title: 'Unit', width: 65 },
      { key: 'quantity', title: 'Quantity', type: 'number', decimals: 3, trimZeros: true, sum: true, width: 100 },
      { key: 'price', title: 'Price', type: 'number', decimals: 4, trimZeros: true, width: 100 },
      { key: 'cash', title: 'Cash', type: 'number', sum: true, width: 115 },
      { key: 'note', title: 'Note', width: 150 },
    ],
    onChange(row, key) {
      if (row && (key === 'quantity' || key === 'price')) {
        grid.setValue(row, 'cash', Util.roundTo(Util.numberOrZero(row.quantity) * Util.numberOrZero(row.price), 2));
      }
    },
  });
  return grid;
}
