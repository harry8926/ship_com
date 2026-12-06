// Small SVG charts shared by the pages: columns, horizontal bars, donut, multi-series line with crosshair.
// Colours come from the theme (--s1 … --s6 categorical, --neg for losses); text always uses text colours.
/* global App */
const Charts = (() => {
  const E = (s) => App.esc(s);
  const compact = (v) => {
    const a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (a >= 1e4) return (v / 1e3).toFixed(0) + 'K';
    if (a >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(Math.round(v * 100) / 100);
  };
  const niceStep = (span, n) => { const raw = span / n, p = 10 ** Math.floor(Math.log10(raw || 1)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) || p * 10; };
  const scale = (lo, hi, n = 4) => {
    lo = Math.min(0, lo); hi = Math.max(0, hi);
    if (lo === hi) hi = 1;
    const step = niceStep(hi - lo, n);
    return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
  };

  // one tooltip for every chart: elements with data-tip (already escaped HTML)
  let tip;
  function initTip() {
    if (tip) return;
    tip = document.getElementById('tip') || Object.assign(document.createElement('div'), { id: 'tip' });
    document.body.appendChild(tip);
    const place = (x, y) => {
      tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = Math.min(y + 14, innerHeight - tip.offsetHeight - 8) + 'px';
    };
    document.addEventListener('mousemove', (e) => {
      if (e.target.closest && e.target.closest('[data-xhair]')) return; // the line chart drives its own tooltip
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (!t) { tip.style.display = 'none'; return; }
      tip.innerHTML = t.getAttribute('data-tip'); tip.style.display = 'block'; place(e.clientX, e.clientY);
    });
    document.addEventListener('focusin', (e) => {
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (!t) return;
      const r = t.getBoundingClientRect();
      tip.innerHTML = t.getAttribute('data-tip'); tip.style.display = 'block'; place(r.right, r.top);
    });
    document.addEventListener('focusout', () => { tip.style.display = 'none'; });
  }
  const show = (html, x, y) => { initTip(); tip.innerHTML = html; tip.style.display = 'block'; tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = Math.min(y + 14, innerHeight - tip.offsetHeight - 8) + 'px'; };
  const hide = () => { if (tip) tip.style.display = 'none'; };

  // columns from a zero baseline: ≤24px thick, 4px rounded data end, value on the cap
  function columns(el, data, o = {}) {
    initTip();
    const W = Math.max(el.clientWidth, 300), H = o.height || 250, pl = 50, pr = 10, pt = 22, pb = o.rotate ? 52 : 30;
    const sc = scale(Math.min(...data.map((d) => d.value)), Math.max(...data.map((d) => d.value)));
    const y = (v) => pt + (sc.hi - v) / (sc.hi - sc.lo) * (H - pt - pb);
    const band = (W - pl - pr) / Math.max(data.length, 1), bw = Math.min(24, band * 0.55), r = 4;
    let s = '';
    for (let v = sc.lo; v <= sc.hi + 1e-9; v += sc.step) s += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end">${compact(v)}</text>`;
    const showVals = band >= 34;
    data.forEach((d, i) => {
      const cx = pl + band * i + band / 2, x = cx - bw / 2, y0 = y(0), y1 = y(d.value), h = Math.abs(y1 - y0), rr = Math.min(r, h);
      const path = d.value >= 0
        ? `M${x},${y0}V${y1 + rr}Q${x},${y1} ${x + rr},${y1}H${x + bw - rr}Q${x + bw},${y1} ${x + bw},${y1 + rr}V${y0}Z`
        : `M${x},${y0}V${y1 - rr}Q${x},${y1} ${x + rr},${y1}H${x + bw - rr}Q${x + bw},${y1} ${x + bw},${y1 - rr}V${y0}Z`;
      if (d.value) s += `<path d="${path}" style="fill:var(${d.value < 0 ? '--neg' : o.color || '--s1'})"/>`;
      if (showVals && d.value) s += `<text class="val" x="${cx}" y="${d.value < 0 ? y1 + 14 : y1 - 6}" text-anchor="middle">${compact(d.value)}</text>`;
      const lab = d.label.length > 12 ? d.label.slice(0, 11) + '…' : d.label;
      s += o.rotate ? `<text x="${cx}" y="${H - pb + 14}" text-anchor="end" transform="rotate(-35 ${cx} ${H - pb + 14})">${E(lab)}</text>`
        : `<text x="${cx}" y="${H - 10}" text-anchor="middle">${E(lab)}</text>`;
      s += `<rect class="hit" x="${pl + band * i}" y="${pt}" width="${band}" height="${H - pt - pb}" data-tip="${E(d.tip)}" tabindex="0"${d.href ? ` data-href="${E(d.href)}"` : ''}/>`;
    });
    s += `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" style="stroke:var(--muted);stroke-width:1"/>`;
    el.innerHTML = `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="${E(o.label || '')}">${s}</svg>`;
    el.querySelectorAll('[data-href]').forEach((r) => { r.style.cursor = 'pointer'; r.addEventListener('click', () => (location.href = r.dataset.href)); });
  }

  // horizontal bars from a zero baseline, value at the tip
  function hbars(el, data, o = {}) {
    initTip();
    const max = Math.max(1e-9, ...data.map((d) => Math.abs(d.value)));
    el.innerHTML = data.map((d) => `<div style="display:grid;grid-template-columns:${o.labelWidth || 150}px 1fr ${o.valueWidth || 110}px;gap:10px;align-items:center;margin:8px 0" data-tip="${E(d.tip)}" tabindex="0">
      <span style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${E(d.label)}</span>
      <span style="height:12px;background:var(--card2);border-radius:4px;overflow:hidden"><span style="display:block;height:100%;width:${Math.abs(d.value) / max * 100}%;background:var(${d.value < 0 ? '--neg' : o.color || '--s1'});border-radius:0 4px 4px 0"></span></span>
      <b class="num" style="font-size:13px">${E(d.display ?? App.fmt(d.value))}</b></div>`).join('') || '<p class="muted">No data</p>';
  }

  // donut with a 2px surface gap between segments; parts: [{label, n, c (slot var name), tip}]
  function donut(el, parts, o = {}) {
    initTip();
    const total = parts.reduce((a, p) => a + p.n, 0), R = 78, r = 54, c = 90;
    let a0 = -Math.PI / 2, s = '';
    const pt = (a, rad) => `${c + rad * Math.cos(a)},${c + rad * Math.sin(a)}`;
    parts.filter((p) => p.n).forEach((p) => {
      const a1 = a0 + (p.n / total) * Math.PI * 2 - (p.n === total ? 0.0001 : 0), big = a1 - a0 > Math.PI ? 1 : 0;
      s += `<path d="M${pt(a0, R)}A${R},${R} 0 ${big} 1 ${pt(a1, R)}L${pt(a1, r)}A${r},${r} 0 ${big} 0 ${pt(a0, r)}Z" style="fill:var(--${p.c});stroke:var(--card);stroke-width:2" data-tip="${E(p.tip || p.label)}"/>`;
      a0 = a1;
    });
    el.innerHTML = `<div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"><svg class="chart" width="180" height="180" style="width:180px" role="img" aria-label="${E(o.label || '')}">${s}
      <text x="90" y="88" text-anchor="middle" style="font-size:26px;font-weight:700;fill:var(--text)">${total}</text><text x="90" y="108" text-anchor="middle">${E(o.unit || '')}</text></svg>
      <div class="legend" style="flex:1;min-width:160px">${parts.map((p) => `<div><i style="background:var(--${p.c})"></i>${E(p.label)}<b>${p.n}</b></div>`).join('')}</div></div>`;
  }

  // lines over a shared x axis; series: [{name, slot (0-based colour slot), values}]. Crosshair + one tooltip for all series.
  function line(el, d, o = {}) {
    initTip();
    const { labels, series } = d;
    if (!labels.length || !series.length) { el.innerHTML = `<p class="muted">${E(o.empty || 'No data')}</p>`; return; }
    const W = Math.max(el.clientWidth, 320), H = o.height || 260, pl = 54, pr = 90, pt = 14, pb = 30;
    const sc = scale(Math.min(...series.flatMap((x) => x.values)), Math.max(...series.flatMap((x) => x.values)));
    const x = (i) => pl + (labels.length === 1 ? (W - pl - pr) / 2 : i * (W - pl - pr) / (labels.length - 1));
    const y = (v) => pt + (sc.hi - v) / (sc.hi - sc.lo) * (H - pt - pb);
    const col = (sl) => `var(--s${(sl % 6) + 1})`;
    let s = '';
    for (let v = sc.lo; v <= sc.hi + 1e-9; v += sc.step) s += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end">${compact(v)}</text>`;
    const every = Math.max(1, Math.ceil(labels.length / Math.floor((W - pl - pr) / 64)));
    labels.forEach((l, i) => { if (i % every === 0 || i === labels.length - 1) s += `<text x="${x(i)}" y="${H - 10}" text-anchor="middle">${E(o.fmtX ? o.fmtX(l) : l)}</text>`; });
    series.forEach((se) => {
      s += `<polyline points="${se.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" style="fill:none;stroke:${col(se.slot)};stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>`;
      const li = se.values.length - 1;
      s += `<circle cx="${x(li)}" cy="${y(se.values[li])}" r="4" style="fill:${col(se.slot)};stroke:var(--card);stroke-width:2"/>`;
    });
    // end labels when they do not collide (the legend always carries identity)
    const ends = series.map((se) => ({ se, y: y(se.values[se.values.length - 1]) })).sort((a, b) => a.y - b.y);
    const collide = ends.some((e, i) => i && e.y - ends[i - 1].y < 13);
    if (!collide && series.length <= 6) ends.forEach((e) => { s += `<text x="${x(labels.length - 1) + 8}" y="${e.y + 4}" style="fill:var(--text);font-weight:600">${E(e.se.name.length > 11 ? e.se.name.slice(0, 10) + '…' : e.se.name)}</text>`; });
    s += `<line class="xh" x1="0" x2="0" y1="${pt}" y2="${H - pb}" style="stroke:var(--muted);stroke-width:1;display:none"/>`;
    s += `<rect data-xhair="1" x="${pl - 10}" y="${pt}" width="${W - pl - pr + 20}" height="${H - pt - pb}" style="fill:transparent;cursor:crosshair" tabindex="0"/>`;
    const legend = series.length > 1 ? `<div style="display:flex;flex-wrap:wrap;gap:6px 16px;margin-bottom:8px;font-size:13px">${series.map((se) =>
      `<span style="display:inline-flex;align-items:center;gap:6px"><i style="width:14px;height:2px;border-radius:1px;background:${col(se.slot)}"></i>${E(se.name)}</span>`).join('')}</div>` : '';
    el.innerHTML = `${legend}<svg class="chart" width="${W}" height="${H}" role="img" aria-label="${E(o.label || '')}">${s}</svg>`;
    const svg = el.querySelector('svg'), xh = svg.querySelector('.xh'), hit = svg.querySelector('[data-xhair]');
    const at = (i) => {
      xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.style.display = '';
      const rows = series.map((se) => ({ se, v: se.values[i] })).sort((a, b) => b.v - a.v);
      return `<div class="muted" style="margin-bottom:4px">${E(o.fmtX ? o.fmtX(labels[i]) : labels[i])}</div>${rows.map((r) =>
        `<div style="display:flex;align-items:center;gap:8px"><i style="width:12px;height:2px;background:${col(r.se.slot)}"></i><b style="margin-right:auto">${E(o.fmtY ? o.fmtY(r.v) : App.fmt(r.v))}</b><span class="muted">${E(r.se.name)}</span></div>`).join('')}`;
    };
    const nearest = (cx) => Math.max(0, Math.min(labels.length - 1, Math.round((cx - pl) / ((W - pl - pr) / Math.max(labels.length - 1, 1)))));
    hit.addEventListener('pointermove', (e) => { const b = svg.getBoundingClientRect(); show(at(nearest(e.clientX - b.left)), e.clientX, e.clientY); });
    hit.addEventListener('pointerleave', () => { xh.style.display = 'none'; hide(); });
    let ki = labels.length - 1;
    hit.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); ki = Math.max(0, Math.min(labels.length - 1, ki + (e.key === 'ArrowLeft' ? -1 : 1)));
      const b = svg.getBoundingClientRect(); show(at(ki), b.left + x(ki), b.top + pt);
    });
    hit.addEventListener('focus', () => { const b = svg.getBoundingClientRect(); show(at(ki), b.left + x(ki), b.top + pt); });
    hit.addEventListener('blur', () => { xh.style.display = 'none'; hide(); });
  }

  // redraw on resize (debounced)
  function onResize(fn) { let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fn, 150); }); }

  return { columns, hbars, donut, line, compact, onResize };
})();
