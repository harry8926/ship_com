import { bindGridPrint } from '../grid/print.js';

export function setupPrint({ m, t, fields, panels }) {
  const printButton = m.querySelector('#print-transaction');
  printButton.onclick = () => window.print();
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'p') return;
    if (printButton.classList.contains('hidden') || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (!e.repeat) printButton.click();
  });
  bindGridPrint(() => {
    const tab = m.querySelector('#tabs .on');
    const panel = panels[tab.dataset.tab];
    if (panel) return { grid: panel.grid, title: `${t.ship_name} · ${t.sailing_no} · ${tab.textContent}`, fields };
  });
  return printButton;
}
