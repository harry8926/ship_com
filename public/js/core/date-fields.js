import { toast } from './api.js';
import { Util } from './util.js';

const { formatDate: fd, formatDateTime: fdt, parseDate, parseDateTime } = Util;
// Every <input type="date|datetime-local"> on a page becomes a text field in this format. Its .value still reads and
// writes ISO (yyyy-mm-dd / yyyy-mm-ddTHH:mm), so page code is unchanged. Click the calendar at the right, or Alt+↓, for a picker.
const VALUE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
let picker = null;
function openPicker(el) {
  if (!picker) {
    picker = document.createElement('input');
    picker.tabIndex = -1;
    picker.setAttribute('aria-hidden', 'true');
    picker.className = 'native-date-picker';
    document.body.appendChild(picker);
    picker.addEventListener('change', () => {
      const t = picker._for;
      if (t && picker.value) {
        t.value = picker.value;
        t.dispatchEvent(new Event('input', { bubbles: true }));
        t.dispatchEvent(new Event('change', { bubbles: true }));
        t.focus();
      }
    });
  }
  const r = el.getBoundingClientRect();
  picker.type = el._dtKind === 'datetime' ? 'datetime-local' : 'date';
  picker.style.left = r.left + 'px';
  picker.style.top = r.bottom + 'px';
  picker._for = el;
  picker.value = el.value || '';
  try {
    picker.showPicker();
  } catch {
    picker.focus();
    picker.click();
  }
}
function dateField(el) {
  if (el._dtKind) return;
  const kind = el.type === 'datetime-local' ? 'datetime' : 'date';
  const show = kind === 'date' ? fd : fdt,
    parse = kind === 'date' ? parseDate : parseDateTime;
  let iso = VALUE.get.call(el) || '';
  el._dtKind = kind;
  el.type = 'text';
  el.classList.add('dtf');
  el.autocomplete = 'off';
  el.placeholder = el.placeholder || (kind === 'date' ? 'yyyy.m.d' : 'yyyy.m.d hh:mm');
  if (!el.title)
    el.title =
      (kind === 'date' ? 'Date as yyyy.m.d, e.g. 2026.12.6' : 'Date and time as yyyy.m.d hh:mm') +
      ' · Alt+↓ or the calendar opens a picker';
  Object.defineProperty(el, 'value', {
    configurable: true,
    get: () => iso,
    set: (v) => {
      const x = String(v ?? '').replace(' ', 'T');
      iso = kind === 'date' ? x.slice(0, 10) : x.slice(0, 16);
      VALUE.set.call(el, iso ? show(iso) : '');
      el.classList.remove('bad');
    },
  });
  VALUE.set.call(el, iso ? show(iso) : '');
  // while typing: take the value as soon as it is a complete date
  el.addEventListener(
    'input',
    (e) => {
      if (e.isTrusted) {
        const v = parse(VALUE.get.call(el));
        if (v !== null) iso = v;
        el.classList.toggle('bad', v === null);
      }
    },
    true,
  );
  const commit = () => {
    const v = parse(VALUE.get.call(el));
    if (v === null) {
      toast(kind === 'date' ? 'Enter the date as yyyy.m.d, e.g. 2026.12.6' : 'Enter as yyyy.m.d hh:mm', 'err');
      VALUE.set.call(el, iso ? show(iso) : '');
    } else VALUE.set.call(el, v ? show(v) : '');
    el.classList.remove('bad');
  };
  el.addEventListener('blur', commit);
  el.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter') commit();
      else if (e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        if (!el.readOnly && !el.disabled) openPicker(el);
      }
    },
    true,
  );
  el.addEventListener('click', (e) => {
    if (!el.readOnly && !el.disabled && e.offsetX > el.clientWidth - 24) openPicker(el);
  });
}
function dateFields(root) {
  if (root.matches && root.matches('input[type=date],input[type=datetime-local]')) dateField(root);
  if (root.querySelectorAll) root.querySelectorAll('input[type=date],input[type=datetime-local]').forEach(dateField);
}
if (typeof MutationObserver !== 'undefined') {
  const start = () => {
    dateFields(document.body);
    new MutationObserver((ms) => ms.forEach((mu) => mu.addedNodes.forEach((n) => n.nodeType === 1 && dateFields(n)))).observe(
      document.body,
      { childList: true, subtree: true },
    );
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
}

export { dateFields };
