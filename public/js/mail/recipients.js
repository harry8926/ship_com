import { App } from '../core/app.js';

const E = App.esc;
const I = App.icon;

export function createRecipientPicker({ contacts, initial, name }) {
  // recipient picker: type part of a full name or user name, pick from the suggestions (↑ ↓ Enter, or click)
  function picker(host, initialIds) {
    const sel = [...new Set(initialIds || [])].filter((id) => contacts.some((c) => c.id === id));
    host.className = 'chips';
    host.innerHTML = '<input placeholder="Type a name or user name…"><div class="sug hidden"></div>';
    const inp = host.querySelector('input');
    const sug = host.querySelector('.sug');
    let hi = 0;
    let opts = [];

    const avatar = (c) =>
      `<span class="recipient-avatar avatar">${c.photo ? `<img src="/uploads/${E(c.photo)}" alt="">` : initial(name(c))}</span>`;

    // bold the typed words inside a text
    const mark = (text, words) => {
      let out = E(text);
      words.forEach((w) => {
        const re = new RegExp(`(${E(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');
        out = out.replace(re, '<b>$1</b>');
      });
      return out;
    };

    const draw = () => {
      host.querySelectorAll('.chip').forEach((c) => c.remove());
      sel.forEach((id) => {
        const c = contacts.find((x) => x.id === id);
        inp.insertAdjacentHTML(
          'beforebegin',
          `<span class="chip" data-id="${id}">${E(name(c))}<button type="button" title="Remove">${I('x')}</button></span>`,
        );
      });
    };

    // all = true: list everybody even with an empty field (↓ key)
    const suggest = (all) => {
      const words = inp.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      // every typed word must be found in the full name or user name; names that start with the text come first
      const score = (c) => {
        const full = String(c.full_name || '').toLowerCase();
        const user = String(c.username || '').toLowerCase();
        if (!words.every((w) => full.includes(w) || user.includes(w))) return -1;
        const q = words.join(' ');
        if (!q) return 0;
        if (full.startsWith(q) || user.startsWith(q)) return 3;
        if (full.split(/\s+/).some((p) => p.startsWith(words[0]))) return 2;
        return 1;
      };
      opts = contacts
        .filter((c) => !sel.includes(c.id))
        .map((c) => [c, score(c)])
        .filter(([, s]) => s >= 0)
        .sort((x, y) => y[1] - x[1])
        .slice(0, 8)
        .map(([c]) => c);
      hi = 0;
      sug.innerHTML = opts.length
        ? opts
            .map(
              (c, i) =>
                `<div data-id="${c.id}" class="${i === 0 ? 'on' : ''}">${avatar(c)}
                  <span>${mark(name(c), words)} <span class="muted">${mark(c.username, words)}</span></span></div>`,
            )
            .join('')
        : `<p class="recipient-empty muted">${words.length ? 'No user found' : 'Everybody is added'}</p>`;
      sug.classList.toggle('hidden', document.activeElement !== inp || (!words.length && all !== true));
    };

    const add = (id) => {
      if (!sel.includes(id)) sel.push(id);
      inp.value = '';
      draw();
      sug.classList.add('hidden');
      inp.focus();
    };

    host.addEventListener('click', (e) => {
      const rm = e.target.closest('.chip button');
      if (rm) {
        sel.splice(sel.indexOf(Number(rm.parentElement.dataset.id)), 1);
        draw();
        return;
      }
      const s = e.target.closest('.sug div[data-id]');
      if (s) {
        add(Number(s.dataset.id));
        return;
      }
      inp.focus();
    });
    // keep the focus in the field when a suggestion is clicked
    sug.addEventListener('mousedown', (e) => e.preventDefault());
    inp.addEventListener('input', suggest);
    inp.addEventListener('blur', () => setTimeout(() => sug.classList.add('hidden'), 150));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && sug.classList.contains('hidden')) {
        e.preventDefault();
        suggest(true);
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length) {
        e.preventDefault();
        hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
        sug.querySelectorAll('div[data-id]').forEach((d, i) => d.classList.toggle('on', i === hi));
        sug.querySelector('div.on')?.scrollIntoView({ block: 'nearest' });
      } else if ((e.key === 'Enter' || e.key === ',') && opts[hi] && !sug.classList.contains('hidden')) {
        e.preventDefault();
        add(opts[hi].id);
      } else if (e.key === 'Escape' && !sug.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        sug.classList.add('hidden');
      } else if (e.key === 'Backspace' && !inp.value && sel.length) {
        sel.pop();
        draw();
      }
    });
    draw();
    return () => sel;
  }

  return picker;
}
