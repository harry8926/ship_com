import { Charts } from '../charts/index.js';
import { App } from '../core/app.js';

const F = App.fmt;
const E = App.esc;

export function createAnalysis({ first, lastDay, fillLoc, tableNumber }) {
  // analysis: previous remain, in, out and current remain per material between two dates
  const an = document.getElementById('tab-analysis');
  an.innerHTML = `<div class="card bar"><label>Start date <input type="date" id="af" value="${first}"></label><label>End date <input type="date" id="at" value="${lastDay}"></label>
    <label>Store / ship <select id="al" class="locsel"></select></label><label>Material <input id="aq" size="12" placeholder="filter"></label>
    <button class="pri" id="ago">${App.icon('chart')} Analyse</button><span class="sp"></span><button id="ax">${App.icon(
    'download',
  )} xlsx</button></div>
    <div id="ares"></div>
    <p class="muted">Cash values are in USD. Previous remain = stock before the start date. In = bought (and moved in, when one store or ship is selected). Out = out + consumed (and moved away, when one store or ship is selected).
    Current remain = previous remain + in − out, at the end date. Grouped by material, standard and unit.
    Movements without a cash amount (moves, out, consume) are valued at the average purchase price of the material. Empty cell = 0.</p>`;
  fillLoc();
  const aq = () => ({ from: an.querySelector('#af').value, to: an.querySelector('#at').value, loc_id: an.querySelector('#al').value });
  const blank = (v, d) => (Number(v) ? tableNumber(v, d) : '');
  const fmtX = (k) => {
    // days as yyyy.m.d, months as yyyy.m
    const [y, mo, da] = k.split('-').map(Number);
    return da ? `${y}.${mo}.${da}` : `${y}.${mo}`;
  };
  let last = null;
  function drawCharts() {
    if (!last) return;
    const d = last;
    const tc = an.querySelector('#topc'),
      lc = an.querySelector('#shipc');
    if (tc)
      Charts.hbars(
        tc,
        d.top.map((t) => ({
          label: `${t.material || '–'}${t.standard ? ' · ' + t.standard : ''}`,
          value: d.topBy === 'cash' ? t.cash : t.qty,
          display: d.topBy === 'cash' ? F(t.cash) : `${F(t.qty, 3)} ${t.unit || ''}`,
          tip: `<b>${E(t.material || '')}</b>${t.standard ? ' · ' + E(t.standard) : ''}<br>Consumed ${E(F(t.qty, 3))} ${E(
            t.unit || '',
          )}<br>Cash ${E(F(t.cash))}`,
        })),
        { labelWidth: 170, valueWidth: 120, color: '--s2' },
      );
    if (lc)
      Charts.line(
        lc,
        { labels: d.byShip.buckets, series: d.byShip.series.map((x) => ({ name: x.ship, slot: x.slot, values: x.values })) },
        { label: 'Consumption cash by ship', fmtX, empty: 'No consumption to ships in this period', height: 260 },
      );
  }
  Charts.onResize(drawCharts);
  async function analysis() {
    const d = (last = await App.api('/api/materials/analysis?' + App.qs(aq())));
    const f = an.querySelector('#aq').value.trim().toLowerCase();
    const list = d.rows.filter(
      (r) =>
        !f ||
        String(r.material || '')
          .toLowerCase()
          .includes(f),
    );
    const tot = (k) => list.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const pair = (r, k) =>
      `<td><div class="ro num">${blank(r[k + '_qty'], 3)}</div></td><td><div class="ro num">${blank(r[k + '_cash'])}</div></td>`;
    const card = (ic, c, l, v, sub) =>
      `<div class="kpi-card"><span class="ic ${c}">${App.icon(
        ic,
      )}</span><div><div class="lbl">${l}</div><div class="val">${v}</div><div class="sub">${sub}</div></div></div>`;
    an.querySelector('#ares').innerHTML = `<div class="material-kpis kpis">
        ${card('materials', 'c1', 'Previous remain', F(tot('prev_cash')), `${list.length} materials`)}
        ${card('download', 'c2', 'In', F(tot('in_cash')), `${list.filter((r) => r.in_qty).length} materials came in`)}
        ${card('upload', 'c3', 'Out', F(tot('out_cash')), `${list.filter((r) => r.out_qty).length} materials went out`)}
        ${card('store', 'c5', 'Current remain', F(tot('remain_cash')), `at ${E(d.to)}`)}</div>
      <div class="material-charts dash">
        <div class="card"><div class="card-h"><h2>Top 10 consumed materials</h2><span class="sp"></span><span class="muted">by ${
          d.topBy === 'cash' ? 'cash' : 'quantity'
        }</span></div><div id="topc"></div></div>
        <div class="card"><div class="card-h"><h2>Consumption cash by ship</h2><span class="sp"></span><span class="muted">per ${
          d.byShip.unit
        }</span></div><div id="shipc"></div>
          ${
            d.byShip.series.length
              ? `<details class="chart-details"><summary class="clickable muted">Show as table</summary><div class="table-scroll"><table class="simple"><tr><th>${
                  d.byShip.unit === 'day' ? 'Day' : 'Month'
                }</th>${d.byShip.series.map((x) => `<th class="num">${E(x.ship)}</th>`).join('')}</tr>
          ${d.byShip.buckets
            .map(
              (b, i) =>
                `<tr><td>${E(fmtX(b))}</td>${d.byShip.series.map((x) => `<td class="num">${blank(x.values[i])}</td>`).join('')}</tr>`,
            )
            .join('')}</table></div></details>`
              : ''
          }</div></div>
      <div class="gwrap"><table class="g an"><thead>
        <tr><th rowspan="2">Material</th><th rowspan="2">Standard</th><th rowspan="2">Unit</th>
          <th colspan="2" class="grp">Previous remain</th><th colspan="2" class="grp">In</th><th colspan="2" class="grp">Out</th><th colspan="2" class="grp">Current remain</th></tr>
        <tr class="sub">${'<th class="num">Quantity</th><th class="num">Cash</th>'.repeat(4)}</tr></thead><tbody>
      ${
        list
          .map(
            (r) => `<tr><td><div class="ro"><b>${E(r.material || '–')}</b></div></td><td><div class="ro">${E(
              r.standard || '',
            )}</div></td><td><div class="ro">${E(r.unit || '')}</div></td>
        ${pair(r, 'prev')}${pair(r, 'in')}${pair(r, 'out')}
        <td><div class="ro num ${r.remain_qty < 0 ? 'neg' : ''}"><b>${blank(r.remain_qty, 3)}</b></div></td><td><div class="ro num ${
              r.remain_cash < 0 ? 'neg' : ''
            }"><b>${blank(r.remain_cash)}</b></div></td></tr>`,
          )
          .join('') || '<tr><td colspan="11"><div class="ro muted">No movements</div></td></tr>'
      }
      </tbody><tfoot><tr><td colspan="3">${list.length} materials · cash totals</td>
        <td></td><td class="num">${blank(tot('prev_cash'))}</td><td></td><td class="num">${blank(tot('in_cash'))}</td>
        <td></td><td class="num">${blank(tot('out_cash'))}</td><td></td><td class="num">${blank(
      tot('remain_cash'),
    )}</td></tr></tfoot></table></div>`;
    drawCharts();
  }
  an.querySelector('#ago').onclick = () => analysis().catch(App.fail);
  an.querySelector('#aq').oninput = () => analysis().catch(App.fail);
  an.querySelector('#ax').onclick = () => App.download('/api/materials/analysis?' + App.qs({ ...aq(), fmt: 'xlsx' }));

  return analysis;
}
