const compact = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(0) + 'K';
  if (a >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(Math.round(v * 100) / 100);
};
const niceStep = (span, n) => {
  const raw = span / n,
    p = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) || p * 10;
};
const scale = (lo, hi, n = 4) => {
  lo = Math.min(0, lo);
  hi = Math.max(0, hi);
  if (lo === hi) hi = 1;
  const step = niceStep(hi - lo, n);
  return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
};

export { compact, scale };
