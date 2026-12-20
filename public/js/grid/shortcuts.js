export function bindGridShortcuts(Grid) {
  window.addEventListener('beforeunload', (e) => {
    if (Grid.anyDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  // global shortcuts on the active table
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]')) return;
    const p = Grid.active && Grid.active.host && Grid.active.host.isConnected && !Grid.active.host.closest('.hidden') ? Grid.active : null;
    const k = e.key.toLowerCase();
    if (!['i', 's', 'o', 'r', 'd'].includes(k) || e.shiftKey) return;
    // Ctrl+R / Ctrl+D act on the table only when the page has one; otherwise the browser keeps its own keys
    if (!p && (k === 'r' || k === 'd')) return;
    e.preventDefault();
    if (!p) return;
    if (k === 'r') {
      document.activeElement?.blur?.();
      p.load(true);
    } else if (k === 'd') p.del();
    else if (k === 'i') p.add();
    else if (k === 's') {
      document.activeElement?.blur?.();
      p.save();
    } else if (k === 'o') p.exportAs((p.o.export || ['xlsx'])[0]);
  });
}
