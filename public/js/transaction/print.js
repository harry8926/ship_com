import { App } from '../core/app.js';

const E = App.esc;

export function setupPrint({ m, t, fields, panels }) {
  // Render plain text so print can wrap long values and include rows outside the scroll area.
  const printButton = m.querySelector('#print-transaction');
  const report = document.createElement('section');
  report.className = 'transaction-report';
  document.body.appendChild(report);
  printButton.onclick = () => window.print();
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'p') return;
    if (printButton.classList.contains('hidden') || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (!e.repeat) printButton.click();
  });
  window.addEventListener('beforeprint', () => {
    const tab = m.querySelector('#tabs .on');
    const panel = panels[tab.dataset.tab];
    if (!panel) return;
    const grid = panel.grid;
    const sums = grid.sums();
    report.innerHTML = `<h1>${E(t.ship_name)} · ${E(t.sailing_no)} · ${E(tab.textContent)}</h1>
      <div class="transaction-metadata">${fields.map((field) => `<div><b>${field.name}</b> ${E(field.value)}</div>`).join('')}</div>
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

  return printButton;
}
