import { App } from '../core/app.js';
import { Grid } from '../grid/grid.js';
import { TablePanel } from '../grid/table-panel.js';

// Tax company: tax payments (date, cash) and the planned cash per year.
async function start() {
  await App.init('tax');
  const F = App.fmt;
  const m = document.getElementById('main');
  let year = new Date().getFullYear();
  m.innerHTML = `<div class="bar"><h1 class="page-bar-title">Tax</h1><span class="sp"></span><label>Year <input type="number" id="yr" value="${year}" class="tax-year"></label></div>
    <div class="kpis" id="kpi"></div><div class="grid2"><div id="pay"></div><div id="plan"></div></div>`;
  const kpi = () => {
    const paid = pay.grid.sums().cash || 0,
      planned = plan.grid.sums().planned_cash || 0;
    const card = (ic, c, l, v, sub, neg) =>
      `<div class="kpi-card"><span class="ic ${c}">${App.icon(ic)}</span><div><div class="lbl">${l}</div><div class="val ${
        neg ? 'neg' : ''
      }">${v}</div><div class="sub">${sub}</div></div></div>`;
    const pct = planned ? Math.round((paid / planned) * 100) : 0;
    document.getElementById('kpi').innerHTML =
      card('chart', 'c1', `Planned ${year}`, F(planned), 'plan of the year') +
      card('tax', 'c2', `Paid ${year}`, F(paid), `${pct}% of the plan`) +
      card(
        'dollar',
        'c3',
        'Remaining',
        F(planned - paid),
        planned - paid < 0 ? 'paid more than planned' : 'still to pay',
        planned - paid < 0,
      );
  };
  const pay = new TablePanel({
    host: '#pay',
    resource: 'tax_payments',
    module: 'tax',
    title: 'Tax payments',
    params: () => ({ year }),
    onLoad: kpi,
    onChange: kpi,
    exportTitle: () => `Tax payments ${year}`,
    newRow: () => ({ pay_date: App.today() }),
    columns: [
      { key: 'pay_date', title: 'Date', type: 'date' },
      { key: 'tax_kind', title: 'Tax', width: 140 },
      { key: 'cash', title: 'Cash', type: 'number', sum: true, width: 120 },
      { key: 'note', title: 'Note', width: 200 },
    ],
  });
  const plan = new TablePanel({
    host: '#plan',
    resource: 'tax_plans',
    module: 'tax',
    title: "Plan of the year's cash",
    params: () => ({ year }),
    onLoad: kpi,
    onChange: kpi,
    exportTitle: () => `Tax plan ${year}`,
    newRow: () => ({ plan_year: year }),
    columns: [
      { key: 'plan_year', title: 'Year', type: 'int', width: 60 },
      { key: 'tax_kind', title: 'Tax', width: 140 },
      { key: 'planned_cash', title: 'Planned cash', type: 'number', sum: true, width: 120 },
      { key: 'note', title: 'Note', width: 200 },
    ],
  });
  [pay, plan].forEach((p) => p.host.addEventListener('focusin', () => (Grid.active = p)));
  m.querySelector('#yr').onchange = async (e) => {
    year = Number(e.target.value);
    await pay.load(true);
    await plan.load(true);
  };
  Grid.active = pay;
  pay.load();
  plan.load();
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
