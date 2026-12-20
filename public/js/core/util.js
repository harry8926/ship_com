// Shared date, number and string helpers for the browser.
export const Util = (() => {
  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function formatNumber(n, d = 2, { maxDecimals = d, useGrouping = true } = {}) {
    if (n === null || n === undefined || n === '') return '';
    const value = Number(n);
    if (!Number.isFinite(value)) return '';
    return value
      .toLocaleString('en-US', {
        minimumFractionDigits: d,
        maximumFractionDigits: maxDecimals,
        useGrouping,
      })
      .replace(/,/g, ' ');
  }
  // dates are shown and typed as yyyy.m.d (2026.12.6), stored as yyyy-mm-dd
  const pad = (n) => String(n).padStart(2, '0');
  function formatDate(v) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v ?? ''));
    return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])}` : v ?? '';
  }
  function formatDateTime(v) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(String(v ?? ''));
    return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])} ${pad(m[4])}:${m[5]}` : formatDate(v);
  }
  // typed text → 'yyyy-mm-dd' ('' when empty, null when not a date). Accepts 2026.12.6, 2026-12-06, 2026/12/6, 20261206, 12.6 (this year)
  function parseDate(t) {
    t = String(t ?? '').trim();
    if (!t) return '';
    let m = /^(\d{4})[.\-/ ](\d{1,2})[.\-/ ](\d{1,2})\.?$/.exec(t) || /^(\d{4})(\d{2})(\d{2})$/.exec(t);
    if (!m && (m = /^(\d{1,2})[.\-/](\d{1,2})\.?$/.exec(t))) m = [t, new Date().getFullYear(), m[1], m[2]];
    if (!m) return null;
    const y = Number(m[1]),
      mo = Number(m[2]),
      d = Number(m[3]);
    const x = new Date(Date.UTC(y, mo - 1, d));
    if (y < 1900 || y > 2200 || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  // 'yyyy.m.d HH:mm' → 'yyyy-mm-ddTHH:mm' (time optional, 00:00)
  function parseDateTime(t) {
    t = String(t ?? '').trim();
    if (!t) return '';
    const m = /^(.+?)(?:[ T]+(\d{1,2}):(\d{2}))?$/.exec(t);
    const d = m && parseDate(m[1]);
    if (!d) return null;
    const h = Number(m[2] || 0),
      mi = Number(m[3] || 0);
    if (h > 23 || mi > 59) return null;
    return `${d}T${pad(h)}:${pad(mi)}`;
  }

  function localDateISO(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  const today = () => localDateISO(new Date());

  function monthRange(date = new Date()) {
    const year = date.getFullYear();
    const month = date.getMonth();
    return {
      from: localDateISO(new Date(year, month, 1)),
      to: localDateISO(new Date(year, month + 1, 0)),
    };
  }

  const numberOrZero = (value) => Number(String(value ?? '').replace(/,/g, '')) || 0;

  function roundTo(value, decimals) {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
  }

  const queryString = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();

  return {
    escapeHtml,
    formatNumber,
    formatDate,
    formatDateTime,
    parseDate,
    parseDateTime,
    localDateISO,
    today,
    monthRange,
    numberOrZero,
    roundTo,
    queryString,
  };
})();
