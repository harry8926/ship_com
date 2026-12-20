import { api } from './api.js';

export function createThemeMenu(icon, signedIn) {
  const { THEMES } = Constants;
  function setTheme(t, save = true) {
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('theme', t);
    document.querySelectorAll('.themes button[data-t]').forEach((b) => {
      b.classList.toggle('on', b.dataset.t === t);
      b.setAttribute('aria-selected', b.dataset.t === t);
    });
    // the collapsed theme menu shows the current theme
    const th = THEMES.find(([k]) => k === t);
    if (th)
      document.querySelectorAll('.themes.dd .tcur').forEach((b) => {
        b.querySelector('span').textContent = th[1];
      });
    if (save && signedIn()) api('/api/prefs/theme', { method: 'PUT', body: { theme: t } }).catch(() => {});
    window.dispatchEvent(new CustomEvent('themechange', { detail: t }));
  }
  // theme menu: collapsed to the current theme; click it to open the list
  const themeSwitch = () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const [, cl] = THEMES.find(([k]) => k === cur) || THEMES[0];
    return `<div class="themes dd"><button type="button" class="tcur" aria-haspopup="listbox" aria-expanded="false" title="Theme"><i></i><span>${cl}</span>${icon(
      'down',
      'chev',
    )}</button>
      <div class="tlist" role="listbox" aria-label="Theme" hidden>${THEMES.map(
        ([k, l]) =>
          `<button type="button" role="option" data-t="${k}" aria-selected="${k === cur}" class="${
            k === cur ? 'on' : ''
          }"><i></i>${l}</button>`,
      ).join('')}</div></div>`;
  };
  function bindThemes(root) {
    root.querySelectorAll('.themes.dd').forEach((dd) => {
      const cur = dd.querySelector('.tcur'),
        list = dd.querySelector('.tlist');
      const open = (on) => {
        list.hidden = !on;
        cur.setAttribute('aria-expanded', on);
        dd.classList.toggle('open', on);
        if (on) (list.querySelector('.on') || list.querySelector('button')).focus();
      };
      cur.onclick = () => open(list.hidden);
      list.querySelectorAll('button[data-t]').forEach(
        (b) =>
          (b.onclick = () => {
            setTheme(b.dataset.t);
            open(false);
            cur.focus();
          }),
      );
      dd.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !list.hidden) {
          e.stopPropagation();
          open(false);
          cur.focus();
          return;
        }
        if (list.hidden || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        const bs = [...list.querySelectorAll('button')],
          i = bs.indexOf(document.activeElement);
        bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus();
      });
      document.addEventListener('click', (e) => {
        if (!list.hidden && !dd.contains(e.target)) open(false);
      });
      dd.addEventListener('focusout', (e) => {
        if (!list.hidden && !dd.contains(e.relatedTarget)) open(false);
      });
    });
    // a row of theme buttons (not collapsed)
    root.querySelectorAll('.themes:not(.dd) button[data-t]').forEach((b) => (b.onclick = () => setTheme(b.dataset.t)));
  }
  return { setTheme, themeSwitch, bindThemes };
}
