import { App } from '../core/app.js';

const F = App.fmt;
const E = App.esc;

export function createProfit({ id }) {
  // profit
  const pr = document.getElementById('tab-profit');
  async function profit() {
    const s = await App.api(`/api/sailing/${id}/summary`);
    const c = (x) => (x < 0 ? 'neg' : 'pos');
    const b = s.budget;
    pr.innerHTML = `<div class="bar"><button id="pexp">${App.icon(
      'download',
    )}xlsx</button><button id="pref" class="iconbtn" title="Reload">${App.icon('refresh')}</button></div><div class="grid2">
      <div class="card"><h2 class="card-title-flush">Profit of the transaction</h2><table class="simple">
      <tr><td>Income (goods in)</td><td class="num">${F(s.income)}</td></tr><tr><td>Other income (fees in)</td><td class="num">${F(
      s.fee_in,
    )}</td></tr>
      <tr><td>Expense (goods out)</td><td class="num neg">−${F(s.expense)}</td></tr><tr><td>Crew salary (${
      s.crew
    } marines)</td><td class="num neg">−${F(s.salary)}</td></tr>
      <tr><td>Fees paid</td><td class="num neg">−${F(s.fee_out)}</td></tr>
      <tr><th>Profit</th><th class="transaction-profit num ${c(s.profit)}">${F(s.profit)}</th></tr>
      <tr><td class="muted">Budget profit</td><td class="num muted">${F(b.planned_profit)}</td></tr></table>
      <p class="muted">Fees are linked to this transaction on the Fees page.</p></div>
      <div class="card"><h2 class="card-title-flush">Budget vs. actual</h2><table class="simple"><tr><th></th><th>Item / subject</th><th class="num">Planned</th><th class="num">Actual</th><th class="num">Variance</th></tr>
      ${
        b.rows
          .map(
            (x) => `<tr><td>${x.direction === 'in' ? 'income' : 'expense'}</td><td>${E(x.item || x.subject || '')}${
              x.item && x.subject ? ` <span class="muted">(${E(x.subject)})</span>` : ''
            }</td>
      <td class="num">${F(x.planned_amount)}</td><td class="num">${x.actual === null ? '' : F(x.actual)}</td><td class="num ${
              x.variance === null ? '' : c(x.variance)
            }">${x.variance === null ? '' : F(x.variance)}</td></tr>`,
          )
          .join('') || '<tr><td colspan="5" class="muted">No budget lines</td></tr>'
      }
      <tr><th colspan="2">Planned income / expense</th><th class="num">${F(b.planned_in)} / ${F(
      b.planned_out,
    )}</th><th></th><th></th></tr></table>
      <p class="muted">Actual = goods &amp; cash rows with the same subject and direction.</p></div></div>`;
    pr.querySelector('#pexp').onclick = () => App.download(`/api/sailing/${id}/summary/export`);
    pr.querySelector('#pref').onclick = () => profit().catch(App.fail);
  }

  return profit;
}
