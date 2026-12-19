// Dashboard: KPI cards, certificate alarm, profit chart, ship-state donut, current sailings, cash balances, fleet list, portal.
/* global App, Charts, CalendarSchedule, Constants */
(async () => {
  const { SHIP_STATES: STATE } = Constants;
  const me = await App.init('dashboard');
  const E = App.esc, F = App.fmt, I = App.icon;
  const m = document.getElementById('main');
  const year = new Date().getFullYear();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  m.innerHTML = `<div class="hello"><div><h1>${greet}, ${E(me.full_name || me.username)}</h1>
      <p>${App.fd(App.today())} · ${new Date().toLocaleDateString('en-GB', { weekday: 'long' })} · here is your fleet today</p></div><span class="spacer sp"></span>
      <label class="muted">Year <input id="yr" type="number" value="${year}" class="year-field"></label>
      <label class="muted">Alarm <select id="days"><option value="30">1 month</option><option value="60">2 months</option><option value="90">3 months</option></select></label></div>
    <div class="kpis" id="kpi"></div><div id="alarm"></div><div id="event-schedule"></div><div class="dash" id="blocks"></div>`;
  const schedule = m.querySelector('#event-schedule');
  CalendarSchedule.watch(me, ({ events, alarms }) => {
    const html = (alarms.length ? CalendarSchedule.card('Event reminders', alarms, { alarm: true }) : '') +
      CalendarSchedule.card('Upcoming schedule', events);
    // Keep each list's reading position across automatic schedule refreshes.
    const positions = new Map([...schedule.querySelectorAll('.schedule-list')].map((list) => [list.ariaLabel, list.scrollTop]));
    schedule.innerHTML = html;
    schedule.querySelectorAll('.schedule-list').forEach((list) => { list.scrollTop = positions.get(list.ariaLabel) || 0; });
  });
  function profitChart(el, rows, label) {
    const rotate = rows.length > 8 || rows.length * 86 + 60 > el.parentElement.clientWidth;
    el.style.minWidth = Math.max(300, 60 + rows.length * (rotate ? 52 : 86)) + 'px';
    Charts.columns(el, rows, { label, rotate, height: 280 });
  }
  const hbars = (el, d) => Charts.hbars(el, d, { labelWidth: 110 });
  const donut = (el, parts) => Charts.donut(el, parts.map((p) => ({ ...p, tip: `<b>${E(p.label)}</b><br>${p.n} ship(s)${p.ships.length ? ': ' + E(p.ships.join(', ')) : ''}` })), { label: 'Ship states', unit: 'ships' });

  let data;
  async function load() {
    const d = data = await App.api('/api/dashboard?' + App.qs({ year: document.getElementById('yr').value, days: document.getElementById('days').value }));
    txp = d.profits ? await App.api('/api/sailing/profits?year=' + d.year).catch(() => []) : [];
    const k = [];
    if (d.balances) { const b = d.balances.reduce((s, x) => s + Number(x.balance), 0); k.push(['fees', 'c1', 'Cash balance', F(b), `${d.balances.length} fee types`, b < 0]); }
    if (d.profits) {
      const p = d.profits.reduce((s, r) => s + Number(r.profit), 0), n = d.profits.reduce((s, r) => s + Number(r.sailings), 0);
      k.push(['trend', 'c2', `Profit ${d.year}`, F(p), `${n} sailing transactions`, p < 0]);
      k.push(['sailing', 'c5', 'Current transactions', d.current.length, `${d.current.filter((t) => t.status === 'sailing').length} at sea now`]);
    }
    if (d.expiring) { const ex = d.expiring.filter((x) => x.days_left < 0).length; k.push(['alert', 'c4', 'Certificate alarms', d.expiring.length, `${ex} expired · ${d.expiring.length - ex} expiring soon`]); }
    if (d.tax) k.push(['tax', 'c3', `Tax ${d.year}`, F(d.tax.paid, 0), `of ${F(d.tax.planned, 0)} planned`]);
    document.getElementById('kpi').innerHTML = k.map(([ic, c, l, v, sub, neg]) => `<div class="kpi-card"><span class="ic ${c}">${I(ic)}</span>
      <div><div class="lbl">${l}</div><div class="val ${neg ? 'neg' : ''}">${v}</div><div class="sub">${sub}</div></div></div>`).join('');

    document.getElementById('alarm').innerHTML = d.expiring && d.expiring.length ? `<div class="certificate-alert card alarm"><div class="card-h"><span class="neg">${I('alert')}</span>
      <h2>Certificates expired or expiring within ${document.getElementById('days').selectedOptions[0].text}</h2><span class="sp"></span><a href="/certificates.html#ship">Open certificates →</a></div>
      <div class="alarm-list">${d.expiring.map((x) => `<div class="alarm-item"><span class="alert-kind badge">${x.kind}</span>
      <div><b>${E(x.cert || x.type_name || '')}</b><small>${E(x.owner)} · ${E(App.fd(x.expire_date))}</small></div>
      <span class="d ${x.days_left < 0 ? 'neg' : ''}">${x.days_left < 0 ? 'expired<br>' + -x.days_left + ' d ago' : x.days_left + ' days<br><small>left</small>'}</span></div>`).join('')}</div></div>` : '';

    const b = [];
    if (d.profits) b.push(`<div class="card profit-panel"><div class="card-h"><h2>Profit by ship · ${d.year}</h2><span class="sp"></span><span class="muted">income − expense − salary − fees</span></div><div class="profit-scroll"><div id="pchart"></div></div></div>`);
    if (d.profits) b.push(`<div class="card profit-panel"><div class="card-h"><h2>Profit by sailing transaction · ${d.year}</h2><span class="sp"></span><span class="muted">click a column to open the transaction</span></div><div class="profit-scroll"><div id="txchart"></div></div></div>`);
    if (d.states) b.push(`<div class="card w4"><div class="card-h"><h2>State of ships</h2><span class="sp"></span><a href="/ships.html">Map →</a></div><div id="donut"></div></div>`);
    if (d.current) b.push(`<div class="card"><div class="card-h"><h2>Current transactions</h2><span class="sp"></span><a href="/sailing.html">All →</a></div>
      ${d.current.map((t) => `<a class="tx-item" href="/transaction.html?id=${t.id}"><span class="ic">${I('ship')}</span><div><b>${E(t.ship)} · ${E(t.sailing_no)}</b>
      <small>${E(t.origin || '?')} → ${E(t.destination || '?')} · ${App.fd(t.begin_date)} – ${App.fd(t.end_date)}</small></div>
      <div class="amt"><span class="${t.profit < 0 ? 'neg' : 'pos'}">${F(t.profit)}</span><br><span class="badge ${t.status}">${t.status}</span></div></a>`).join('') || '<p class="muted">No open transactions</p>'}</div>`);
    if (d.balances) b.push(`<div class="card"><div class="card-h"><h2>Balance of cash</h2><span class="sp"></span><a href="/fees.html#bal">Fees →</a></div><div id="bal"></div></div>`);
    if (d.states) b.push(`<div class="card"><div class="card-h"><h2>Fleet</h2><span class="sp"></span><a href="/ships.html">Map →</a></div>${d.states.map((s) => `<div class="tx-item"><span class="ic">${I('ship')}</span><div><b>${E(s.ship)}</b>
      <small>${s.state_time ? E(App.fdt(s.state_time)) : 'no report'}${s.port ? ' · ' + E(s.port) : ''}</small></div>
      <div class="amt">${s.state ? `<span class="badge ${s.state}">${STATE[s.state][0]}</span>` : ''}</div></div>`).join('')}</div>`);
    b.push(`<div class="card w12"><div class="card-h"><h2>Functions</h2></div><div class="portal">${App.NAV.filter(([k]) => k !== 'dashboard' && App.can(k))
      .map(([k, u, t, , sub]) => `<a href="${u}"><span class="ic">${I(k)}</span><span>${t}<small>${sub}</small></span></a>`).join('')}</div></div>`);
    document.getElementById('blocks').innerHTML = b.join('');
    draw();
  }
  let txp = [];
  function draw() {
    const d = data;
    const tc = document.getElementById('txchart');
    if (tc && txp.length) profitChart(tc, txp.map((t) => ({ label: `${t.ship} ${t.sailing_no}`, value: t.profit, href: `/transaction.html?id=${t.id}`,
      tip: `<b>${E(t.ship)} · ${E(t.sailing_no)}</b><br>${E(App.fd(t.begin_date))} – ${E(App.fd(t.end_date))}<br>Income ${F(t.income + t.fee_in)}<br>Expense ${F(t.expense)}<br>Salary ${F(t.salary)}<br>Fees ${F(t.fee_out)}<br><b>Profit ${F(t.profit)}</b>` })),
      'Profit by sailing transaction');
    if (tc && !txp.length) tc.innerHTML = '<p class="muted">No sailing transactions this year</p>';
    const pc = document.getElementById('pchart');
    if (pc) profitChart(pc, d.profits.map((p) => ({ label: p.ship, value: Number(p.profit),
      tip: `<b>${E(p.ship)}</b> · ${p.sailings} sailing(s)<br>Income ${F(p.income)}<br>Expense ${F(p.expense)}<br>Salary ${F(p.salary)}<br>Fees ${F(p.fees)}<br><b>Profit ${F(p.profit)}</b>` })), 'Profit by ship');
    const dn = document.getElementById('donut');
    if (dn) donut(dn, [...Object.entries(STATE).map(([k, [label, c]]) => ({ label, c, ships: d.states.filter((s) => s.state === k).map((s) => s.ship) })),
      { label: 'No report', c: 'line', ships: d.states.filter((s) => !s.state).map((s) => s.ship) }].map((p) => ({ ...p, n: p.ships.length })));
    const bl = document.getElementById('bal');
    if (bl) hbars(bl, d.balances.map((x) => ({ label: x.name, value: Number(x.balance), tip: `<b>${E(x.name)}</b><br>Basic ${F(x.opening_balance)}<br>In ${F(x.cash_in)}<br>Out ${F(x.cash_out)}` })));
  }
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => data && draw(), 150); });
  document.getElementById('yr').onchange = () => load().catch(App.fail);
  document.getElementById('days').onchange = () => load().catch(App.fail);
  load().catch(App.fail);
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
