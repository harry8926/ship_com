import { App } from '../core/app.js';

const E = App.esc;

// Print every row as text, including content outside the grid's scroll area.
export function bindGridPrint(current) {
  const report = document.createElement('section');
  report.className = 'transaction-report';
  document.body.appendChild(report);
  window.addEventListener('beforeprint', () => {
    const data = current();
    if (!data) return;
    const { grid, title, fields } = data;
    const sums = grid.sums();
    report.innerHTML = `<h1>${E(title)}</h1>
      <div class="transaction-metadata">${fields.map((field) => `<div><b>${E(field.name)}</b> ${E(field.value)}</div>`).join('')}</div>
      <table><thead><tr>${grid.columns.map((c) => `<th>${E(c.title)}</th>`).join('')}</tr></thead>
      <tbody>${grid.rows.map((row) => `<tr>${grid.columns.map((c) => `<td>${grid.display(c, row)}</td>`).join('')}</tr>`).join('')}
      <tr>${grid.columns
        .map((c, i) => `<th>${c.sum ? grid.formatNumber(c, sums[c.key]) : i === 0 ? 'Total' : ''}</th>`)
        .join('')}</tr></tbody></table>`;
    document.body.classList.add('printing-transaction');
  });
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-transaction');
    report.replaceChildren();
  });
}
