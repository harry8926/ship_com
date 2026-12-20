import { Charts } from '../charts/index.js';
import { App } from '../core/app.js';

const { esc: E, fmt: F } = App;
const { SHIP_STATES: STATE } = Constants;
function profitChart(el, rows, label) {
  const rotate = rows.length > 8 || rows.length * 86 + 60 > el.parentElement.clientWidth;
  el.style.minWidth = Math.max(300, 60 + rows.length * (rotate ? 52 : 86)) + 'px';
  Charts.columns(el, rows, { label, rotate, height: 280 });
}
const hbars = (el, d) => Charts.hbars(el, d, { labelWidth: 110 });
const donut = (el, parts) =>
  Charts.donut(
    el,
    parts.map((p) => ({ ...p, tip: `<b>${E(p.label)}</b><br>${p.n} ship(s)${p.ships.length ? ': ' + E(p.ships.join(', ')) : ''}` })),
    { label: 'Ship states', unit: 'ships' },
  );

export function drawDashboardCharts(d, txp) {
  const tc = document.getElementById('txchart');
  if (tc && txp.length)
    profitChart(
      tc,
      txp.map((t) => ({
        label: `${t.ship} ${t.sailing_no}`,
        value: t.profit,
        href: `/transaction.html?id=${t.id}`,
        tip: `<b>${E(t.ship)} · ${E(t.sailing_no)}</b><br>${E(App.fd(t.begin_date))} – ${E(App.fd(t.end_date))}<br>Income ${F(
          t.income + t.fee_in,
        )}<br>Expense ${F(t.expense)}<br>Salary ${F(t.salary)}<br>Fees ${F(t.fee_out)}<br><b>Profit ${F(t.profit)}</b>`,
      })),
      'Profit by sailing transaction',
    );
  if (tc && !txp.length) tc.innerHTML = '<p class="muted">No sailing transactions this year</p>';
  const pc = document.getElementById('pchart');
  if (pc)
    profitChart(
      pc,
      d.profits.map((p) => ({
        label: p.ship,
        value: Number(p.profit),
        tip: `<b>${E(p.ship)}</b> · ${p.sailings} sailing(s)<br>Income ${F(p.income)}<br>Expense ${F(p.expense)}<br>Salary ${F(
          p.salary,
        )}<br>Fees ${F(p.fees)}<br><b>Profit ${F(p.profit)}</b>`,
      })),
      'Profit by ship',
    );
  const dn = document.getElementById('donut');
  if (dn)
    donut(
      dn,
      [
        ...Object.entries(STATE).map(([k, [label, c]]) => ({ label, c, ships: d.states.filter((s) => s.state === k).map((s) => s.ship) })),
        { label: 'No report', c: 'line', ships: d.states.filter((s) => !s.state).map((s) => s.ship) },
      ].map((p) => ({ ...p, n: p.ships.length })),
    );
  const bl = document.getElementById('bal');
  if (bl)
    hbars(
      bl,
      d.balances.map((x) => ({
        label: x.name,
        value: Number(x.balance),
        tip: `<b>${E(x.name)}</b><br>Basic ${F(x.opening_balance)}<br>In ${F(x.cash_in)}<br>Out ${F(x.cash_out)}`,
      })),
    );
}
