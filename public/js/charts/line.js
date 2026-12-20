import { App } from '../core/app.js';
import { compact, scale } from './scale.js';
import { initTip, show, hide } from './tooltip.js';

const E = App.esc;
// lines over a shared x axis; series: [{name, slot (0-based colour slot), values}]. Crosshair + one tooltip for all series.
export function line(el, d, o = {}) {
  initTip();
  const { labels, series } = d;
  if (!labels.length || !series.length) {
    el.innerHTML = `<p class="muted">${E(o.empty || 'No data')}</p>`;
    return;
  }
  const W = Math.max(el.clientWidth, 320),
    H = o.height || 260,
    pl = 54,
    pr = 90,
    pt = 14,
    pb = 30;
  const sc = scale(Math.min(...series.flatMap((x) => x.values)), Math.max(...series.flatMap((x) => x.values)));
  const x = (i) => pl + (labels.length === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (labels.length - 1));
  const y = (v) => pt + ((sc.hi - v) / (sc.hi - sc.lo)) * (H - pt - pb);
  const col = (sl) => `var(--s${(sl % 6) + 1})`;
  let s = '';
  for (let v = sc.lo; v <= sc.hi + 1e-9; v += sc.step)
    s += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 8}" y="${
      y(v) + 4
    }" text-anchor="end">${compact(v)}</text>`;
  const every = Math.max(1, Math.ceil(labels.length / Math.floor((W - pl - pr) / 64)));
  labels.forEach((l, i) => {
    if (i % every === 0 || i === labels.length - 1)
      s += `<text x="${x(i)}" y="${H - 10}" text-anchor="middle">${E(o.fmtX ? o.fmtX(l) : l)}</text>`;
  });
  series.forEach((se) => {
    s += `<polyline points="${se.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" class="chart-series" style="--chart-color:${col(
      se.slot,
    )}"/>`;
    const li = se.values.length - 1;
    s += `<circle cx="${x(li)}" cy="${y(se.values[li])}" r="4" class="chart-point" style="--chart-color:${col(se.slot)}"/>`;
  });
  // end labels when they do not collide (the legend always carries identity)
  const ends = series.map((se) => ({ se, y: y(se.values[se.values.length - 1]) })).sort((a, b) => a.y - b.y);
  const collide = ends.some((e, i) => i && e.y - ends[i - 1].y < 13);
  if (!collide && series.length <= 6)
    ends.forEach((e) => {
      s += `<text x="${x(labels.length - 1) + 8}" y="${e.y + 4}" class="val">${E(
        e.se.name.length > 11 ? e.se.name.slice(0, 10) + '…' : e.se.name,
      )}</text>`;
    });
  s += `<line class="xh chart-baseline hidden" x1="0" x2="0" y1="${pt}" y2="${H - pb}"/>`;
  s += `<rect data-xhair="1" x="${pl - 10}" y="${pt}" width="${W - pl - pr + 20}" height="${
    H - pt - pb
  }" class="chart-crosshair-target" tabindex="0"/>`;
  const legend =
    series.length > 1
      ? `<div class="chart-series-legend">${series
          .map((se) => `<span><i style="--chart-color:${col(se.slot)}"></i>${E(se.name)}</span>`)
          .join('')}</div>`
      : '';
  el.innerHTML = `${legend}<svg class="chart" width="${W}" height="${H}" role="img" aria-label="${E(o.label || '')}">${s}</svg>`;
  const svg = el.querySelector('svg'),
    xh = svg.querySelector('.xh'),
    hit = svg.querySelector('[data-xhair]');
  const at = (i) => {
    xh.setAttribute('x1', x(i));
    xh.setAttribute('x2', x(i));
    xh.classList.remove('hidden');
    const rows = series.map((se) => ({ se, v: se.values[i] })).sort((a, b) => b.v - a.v);
    return `<div class="muted chart-tip-label">${E(o.fmtX ? o.fmtX(labels[i]) : labels[i])}</div>${rows
      .map(
        (r) =>
          `<div class="chart-tip-row"><i style="--chart-color:${col(r.se.slot)}"></i><b>${E(
            o.fmtY ? o.fmtY(r.v) : App.fmt(r.v),
          )}</b><span class="muted">${E(r.se.name)}</span></div>`,
      )
      .join('')}`;
  };
  const nearest = (cx) =>
    Math.max(0, Math.min(labels.length - 1, Math.round((cx - pl) / ((W - pl - pr) / Math.max(labels.length - 1, 1)))));
  hit.addEventListener('pointermove', (e) => {
    const b = svg.getBoundingClientRect();
    show(at(nearest(e.clientX - b.left)), e.clientX, e.clientY);
  });
  hit.addEventListener('pointerleave', () => {
    xh.classList.add('hidden');
    hide();
  });
  let ki = labels.length - 1;
  hit.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    ki = Math.max(0, Math.min(labels.length - 1, ki + (e.key === 'ArrowLeft' ? -1 : 1)));
    const b = svg.getBoundingClientRect();
    show(at(ki), b.left + x(ki), b.top + pt);
  });
  hit.addEventListener('focus', () => {
    const b = svg.getBoundingClientRect();
    show(at(ki), b.left + x(ki), b.top + pt);
  });
  hit.addEventListener('blur', () => {
    xh.classList.add('hidden');
    hide();
  });
}
