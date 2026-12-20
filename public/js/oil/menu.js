import { App } from '../core/app.js';

export function setupActions(grid, { editRow, deleteRow }) {
  const menu = document.createElement('div');
  menu.className = 'oil-menu hidden';
  menu.id = 'oil-actions';
  menu.innerHTML = `<button data-action="edit">${App.icon('edit')}Edit</button>
    <button data-action="delete" class="danger">${App.icon('trash')}Delete</button>`;
  document.body.appendChild(menu);
  let trigger, anchor;
  function close() {
    trigger?.setAttribute('aria-expanded', 'false');
    trigger = null;
    menu.classList.add('hidden');
  }
  grid.table.addEventListener('click', (event) => {
    const button = event.target.closest('.oil-more');
    if (!button) return;
    if (trigger === button) {
      close();
      return;
    }
    close();
    trigger = button;
    button.setAttribute('aria-expanded', 'true');
    menu.classList.remove('hidden');
    const rect = button.getBoundingClientRect();
    anchor = rect;
    menu.style.left = Math.max(4, rect.right - menu.offsetWidth) + 'px';
    menu.style.top =
      (rect.bottom + menu.offsetHeight + 8 < innerHeight ? rect.bottom + 4 : Math.max(4, rect.top - menu.offsetHeight - 4)) + 'px';
    menu.querySelector('button').focus({ preventScroll: true });
  });
  menu.onclick = (event) => {
    const action = event.target.closest('button')?.dataset.action;
    if (!action || !trigger) return;
    const row = grid.rowOf(trigger);
    trigger.focus({ preventScroll: true });
    close();
    if (!row) return;
    if (action === 'edit') editRow(row);
    else deleteRow(row);
  };
  document.addEventListener('click', (e) => {
    if (trigger && !trigger.contains(e.target) && !menu.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (trigger && e.key === 'Escape') {
      trigger.focus({ preventScroll: true });
      close();
    }
  });
  menu.addEventListener('focusout', (e) => {
    if (e.relatedTarget && e.relatedTarget !== trigger && !menu.contains(e.relatedTarget)) close();
  });
  window.addEventListener('resize', close);
  window.addEventListener(
    'scroll',
    () => {
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      if (rect.top !== anchor.top || rect.left !== anchor.left) close();
    },
    true,
  );
}
