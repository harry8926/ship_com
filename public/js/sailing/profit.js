import { Charts } from '../charts/index.js';
import { App } from '../core/app.js';

const E = App.esc;

export function createProfitChart({ m, selection, shipLabel }) {
  // profit of each transaction of the selected ship(s) and year
  let prof = [];

  async function profits() {
    const { year, ship } = selection;
    prof = await App.api('/api/sailing/profits?' + App.qs({ year, ship_id: ship || '' }));
    drawProfit();
  }

  function drawProfit() {
    const { year, ship } = selection;
    const el = m.querySelector('#pchart');
    if (!el || m.querySelector('#tab-tx').classList.contains('hidden')) return;
    const F = App.fmt;
    m.querySelector('#pctitle').textContent = `Profit by sailing transaction · ${shipLabel()} ${year}`;
    if (!prof.length) {
      el.innerHTML = '<p class="muted">No transactions in this year</p>';
      m.querySelector('#psum').textContent = '';
      return;
    }
    const bars = prof.map((t) => ({
      label: ship ? t.sailing_no : `${t.ship} ${t.sailing_no}`,
      value: t.profit,
      href: `/transaction.html?id=${t.id}`,
      tip: `<b>${E(t.ship)} · ${E(t.sailing_no)}</b> · ${E(t.status)}<br>
        ${E(t.begin_date || '')} – ${E(t.end_date || '')}<br>
        ${E(t.origin || '?')} → ${E(t.destination || '?')}<br>
        Income ${F(t.income + t.fee_in)}<br>Expense ${F(t.expense)}<br>Salary ${F(t.salary)}<br>Fees ${F(t.fee_out)}<br>
        <b>Profit ${F(t.profit)}</b>`,
    }));
    Charts.columns(el, bars, { label: 'Profit by sailing transaction', rotate: prof.length > 10 || !ship, height: 260 });
    const total = prof.reduce((a, t) => a + t.profit, 0);
    m.querySelector('#psum').innerHTML = `${prof.length} transactions · total profit <b class="${total < 0 ? 'neg' : 'pos'}">${F(
      total,
    )}</b>`;
  }
  Charts.onResize(drawProfit);

  return { profits, drawProfit };
}
