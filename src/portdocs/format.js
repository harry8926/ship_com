// small helpers
const isChinese = (n) => /china|chinese|prc|^cn$|中国|中华|китай/i.test(String(n || '').trim());
const isMaster = (r) => /master|captain|船长|капитан/i.test(String(r || ''));
const num = (v) => (v === null || v === undefined || v === '' ? '' : String(Number(v)));
const tons = (q, unit) => {
  const u = String(unit || '').trim().toLowerCase();
  if (['t', 'ton', 'tons', 'tonne', 'tonnes', 'mt', '吨', 'т', 'тонн'].includes(u)) return Number(q) || 0;
  if (['kg', '千克', '公斤', 'кг'].includes(u)) return (Number(q) || 0) / 1000;
  return null;
};

function fmtDate(v, lang) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(v ?? ''));
  if (!m) return String(v ?? '');
  const d = lang === 'ru' ? `${m[3]}.${m[2]}.${m[1]}` : `${m[1]}-${m[2]}-${m[3]}`;
  return m[4] ? `${d} ${m[4]}:${m[5]}` : d;
}

function daysBetween(a, b) {
  const x = Date.parse(String(a || '').slice(0, 10));
  const y = Date.parse(String(b || '').slice(0, 10));
  return Number.isFinite(x) && Number.isFinite(y) && y >= x ? Math.round((y - x) / 86400000) : null;
}

module.exports = { isChinese, isMaster, num, tons, fmtDate, daysBetween };
