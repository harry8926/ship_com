// dates are shown as yyyy.m.d (2026.12.6) and date-times as yyyy.m.d hh:mm
function fd(v) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v ?? ''));
  return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])}` : String(v ?? '');
}
function fdt(v) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])} ${m[4].padStart(2, '0')}:${m[5]}` : fd(v);
}

// columns: [{key, h, w, t, fmt, sum}] ; value for ref columns is taken from `${key}__label`
function cellValue(c, row) {
  if (c.value) return c.value(row);
  if (c.ref) return row[`${c.key}__label`] ?? '';
  const v = row[c.key];
  if (v === null || v === undefined) return '';
  if (c.t === 'bool') return v ? 'Yes' : 'No';
  if (c.t === 'num' || c.t === 'int') return Number(v);
  if (c.t === 'datetime') return fdt(v);
  return v;
}

function columnsOf(res, only) {
  return Object.entries(res.cols)
    .filter(([k, c]) => c.export !== false && (!only || only.includes(k)))
    .map(([key, c]) => ({ key, ...c }));
}

const safe = (s) => String(s || 'export').replace(/[^\w.\- ]+/g, '_').trim() || 'export';

module.exports = { fd, fdt, cellValue, columnsOf, safe };
