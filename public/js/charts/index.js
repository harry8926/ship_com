import { line } from './line.js';
import { compact, scale } from './scale.js';
import { initTip } from './tooltip.js';
import { App } from '../core/app.js';

// Small SVG charts shared by the pages: columns, horizontal bars, donut, multi-series line with crosshair.
// Colours come from the theme (--s1 … --s6 categorical, --neg for losses); text always uses text colours.
const E = App.esc;
// columns from a zero baseline: ≤24px thick, 4px rounded data end, value on the cap
function columns(el, data, o = {}) {
  initTip();
  const W = Math.max(el.clientWidth, 300),
    H = o.height || 250,
    pl = 50,
    pr = 10,
    pt = 22,
    pb = o.rotate ? 52 : 30;
  const sc = scale(Math.min(...data.map((d) => d.value)), Math.max(...data.map((d) => d.value)));
  const y = (v) => pt + ((sc.hi - v) / (sc.hi - sc.lo)) * (H - pt - pb);
  const band = (W - pl - pr) / Math.max(data.length, 1),
    bw = Math.min(24, band * 0.55),
    r = 4;
  let s = '';
  for (let v = sc.lo; v <= sc.hi + 1e-9; v += sc.step)
    s += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 8}" y="${
      y(v) + 4
    }" text-anchor="end">${compact(v)}</text>`;
  const showVals = band >= 34;
  data.forEach((d, i) => {
    const cx = pl + band * i + band / 2,
      x = cx - bw / 2,
      y0 = y(0),
      y1 = y(d.value),
      h = Math.abs(y1 - y0),
      rr = Math.min(r, h);
    const path =
      d.value >= 0
        ? `M${x},${y0}V${y1 + rr}Q${x},${y1} ${x + rr},${y1}H${x + bw - rr}Q${x + bw},${y1} ${x + bw},${y1 + rr}V${y0}Z`
        : `M${x},${y0}V${y1 - rr}Q${x},${y1} ${x + rr},${y1}H${x + bw - rr}Q${x + bw},${y1} ${x + bw},${y1 - rr}V${y0}Z`;
    if (d.value) s += `<path d="${path}" class="chart-column" style="--chart-color:var(${d.value < 0 ? '--neg' : o.color || '--s1'})"/>`;
    if (showVals && d.value)
      s += `<text class="val" x="${cx}" y="${d.value < 0 ? y1 + 14 : y1 - 6}" text-anchor="middle">${compact(d.value)}</text>`;
    const lab = d.label.length > 12 ? d.label.slice(0, 11) + '…' : d.label;
    s += o.rotate
      ? `<text x="${cx}" y="${H - pb + 14}" text-anchor="end" transform="rotate(-35 ${cx} ${H - pb + 14})">${E(lab)}</text>`
      : `<text x="${cx}" y="${H - 10}" text-anchor="middle">${E(lab)}</text>`;
    s += `<rect class="hit" x="${pl + band * i}" y="${pt}" width="${band}" height="${H - pt - pb}" data-tip="${E(d.tip)}" tabindex="0"${
      d.href ? ` data-href="${E(d.href)}"` : ''
    }/>`;
  });
  s += `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" class="chart-baseline"/>`;
  el.innerHTML = `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="${E(o.label || '')}">${s}</svg>`;
  el.querySelectorAll('[data-href]').forEach((r) => {
    r.addEventListener('click', () => (location.href = r.dataset.href));
  });
}

// horizontal bars from a zero baseline, value at the tip
function hbars(el, data, o = {}) {
  initTip();
  const max = Math.max(1e-9, ...data.map((d) => Math.abs(d.value)));
  el.innerHTML =
    data
      .map(
        (d) => `<div class="chart-bar-row" style="--label-width:${o.labelWidth || 150}px;--value-width:${
          o.valueWidth || 110
        }px" data-tip="${E(d.tip)}" tabindex="0">
    <span class="chart-bar-label">${E(d.label)}</span>
    <span class="chart-bar-track"><span class="chart-bar-fill" style="--bar-width:${(Math.abs(d.value) / max) * 100}%;--chart-color:var(${
          d.value < 0 ? '--neg' : o.color || '--s1'
        })"></span></span>
    <b class="num chart-bar-value">${E(d.display ?? App.fmt(d.value))}</b></div>`,
      )
      .join('') || '<p class="muted">No data</p>';
}

// donut with a 2px surface gap between segments; parts: [{label, n, c (slot var name), tip}]
function donut(el, parts, o = {}) {
  initTip();
  const total = parts.reduce((a, p) => a + p.n, 0),
    R = 78,
    r = 54,
    c = 90;
  let a0 = -Math.PI / 2,
    s = '';
  const pt = (a, rad) => `${c + rad * Math.cos(a)},${c + rad * Math.sin(a)}`;
  parts
    .filter((p) => p.n)
    .forEach((p) => {
      const a1 = a0 + (p.n / total) * Math.PI * 2 - (p.n === total ? 0.0001 : 0),
        big = a1 - a0 > Math.PI ? 1 : 0;
      s += `<path d="M${pt(a0, R)}A${R},${R} 0 ${big} 1 ${pt(a1, R)}L${pt(a1, r)}A${r},${r} 0 ${big} 0 ${pt(
        a0,
        r,
      )}Z" class="chart-slice" style="--chart-color:var(--${p.c})" data-tip="${E(p.tip || p.label)}"/>`;
      a0 = a1;
    });
  el.innerHTML = `<div class="chart-donut"><svg class="chart" width="180" height="180" role="img" aria-label="${E(o.label || '')}">${s}
    <text x="90" y="88" text-anchor="middle" class="donut-total">${total}</text><text x="90" y="108" text-anchor="middle">${E(
    o.unit || '',
  )}</text></svg>
    <div class="legend">${parts
      .map((p) => `<div><i style="--chart-color:var(--${p.c})"></i>${E(p.label)}<b>${p.n}</b></div>`)
      .join('')}</div></div>`;
}

// redraw on resize (debounced)
function onResize(fn) {
  let t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(fn, 150);
  });
}

export const Charts = { columns, hbars, donut, line, compact, onResize };
