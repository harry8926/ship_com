import { Charts } from '../charts/index.js';
import { App } from '../core/app.js';
import { Util } from '../core/util.js';

// Materials wallet. Each payment posts against one saved Buy or Out row.
export function mountMaterialWallet(host, { from, to, canEdit, movementRow }) {
  const { esc: E, fmt: F } = App;
  const usd = (value) => F(value, 0, { maxDecimals: 2 });
  host.innerHTML = `
    ${
      canEdit
        ? `<form class="card bar" data-payment>
      <label>Direction <select name="direction"><option value="in">In · receive from client</option><option value="out">Out · pay client</option></select></label>
      <label>Saved movement <select name="move_id" required></select></label>
      <label>Client <input name="client" list="wallet-clients" maxlength="150" required></label>
      <datalist id="wallet-clients"></datalist>
      <label>Payment date <input name="paid_on" type="date" value="${App.today()}" required></label>
      <label>Paid (USD) <input name="paid_usd" type="number" min="0" step="0.01" required></label>
      <label>Note <input name="note" maxlength="255"></label>
      <button class="pri" type="submit" disabled>Post payment</button>
      <span class="muted" data-payment-summary role="status"></span>
    </form>`
        : ''
    }
    <form class="card bar" data-interval>
      <label>From <input name="from" type="date" value="${from}" required></label>
      <label>To <input name="to" type="date" value="${to}" required></label>
      <button type="submit">Show</button>
    </form>
    <div data-wallet-report></div>`;
  const payment = host.querySelector('[data-payment]');
  const interval = host.querySelector('[data-interval]');
  const output = host.querySelector('[data-wallet-report]');
  let movementRequest = 0;
  let reportRequest = 0;
  let pending = false;
  let movements = [];

  function updateSummary() {
    const { move_id, paid_usd } = payment.elements;
    const movement = movements.find((row) => row.id === Number(move_id.value));
    const status = payment.querySelector('[data-payment-summary]');
    status.textContent = movement
      ? `Movement total: ${usd(movement.billed)} USD · Difference: ${usd(movement.billed - Number(paid_usd.value || 0))} USD`
      : '';
    payment.querySelector('button').disabled = pending || !movement;
  }

  async function loadMovements() {
    if (!payment) return;
    const index = ++movementRequest;
    const { direction, move_id } = payment.elements;
    const previous = move_id.value;
    movements = [];
    move_id.innerHTML = '<option value="">Loading…</option>';
    updateSummary();
    const rows = await App.api('/api/materials/wallet/movements?' + App.qs({ direction: direction.value }));
    if (index !== movementRequest) return;
    movements = rows;
    move_id.innerHTML = `<option value="">${rows.length ? 'Select a saved movement' : 'No unposted movements'}</option>${rows
      .map(
        (row) =>
          `<option value="${row.id}">#${row.id} · ${E(App.fd(row.move_date))} · ${E(row.material)} ${E(row.standard || '')} · ${usd(
            row.billed,
          )} USD</option>`,
      )
      .join('')}`;
    if (movements.some((row) => row.id === Number(previous))) move_id.value = previous;
    updateSummary();
  }

  async function report() {
    const request = ++reportRequest;
    const data = await App.api(
      '/api/materials/wallet?' +
        App.qs({
          from: interval.elements.from.value,
          to: interval.elements.to.value,
        }),
    );
    if (request !== reportRequest) return;
    const { rows, clients, knownClients } = data;
    if (payment)
      payment.querySelector('datalist').innerHTML = knownClients.map((client) => `<option value="${E(client.name)}"></option>`).join('');
    const sum = (key) => clients.reduce((total, client) => total + Number(client[key]), 0);
    const totalCash = Util.roundTo(sum('total_in') - sum('total_out'), 2);
    let cash = Util.roundTo(totalCash - sum('cash_in') + sum('cash_out'), 2);
    const money = (value) => `<td class="num">${usd(value)}</td>`;
    output.innerHTML = `<div class="card">
      <div class="bar"><strong>Cumulative net cash (USD) ${usd(totalCash)}</strong>
        <span>Credit (owed to us) ${usd(sum('credit'))}</span><span>Debt (we owe) ${usd(sum('debt'))}</span></div>
      <p class="muted">Balances are through the end date. A negative difference indicates an overpayment.</p>
      <div class="table-scroll"><table class="simple"><thead><tr><th>Date</th><th>Client</th><th>Movement</th><th>Direction</th>
        <th class="num">Billed USD</th><th class="num">Paid USD</th><th class="num">Difference USD</th><th class="num">Cumulative USD</th><th>Note</th></tr></thead>
      <tbody>${
        rows
          .map((row) => {
            cash = Util.roundTo(cash + (row.direction === 'in' ? 1 : -1) * Number(row.paid_usd), 2);
            return `<tr><td>${E(App.fd(row.paid_on))}</td><td>${E(row.client)}</td><td>#${row.move_id} ${E(row.material)}</td>
          <td>${row.direction === 'in' ? 'In' : 'Out'}</td>${money(row.billed)}${money(row.paid_usd)}${money(row.difference)}${money(
              cash,
            )}<td>${E(row.note)}</td></tr>`;
          })
          .join('') || '<tr><td colspan="9">No payments in this interval.</td></tr>'
      }</tbody></table></div></div>
      <div class="grid2"><div class="card"><h2>Top 10 clients · In (USD)</h2><div data-chart-in></div></div>
        <div class="card"><h2>Top 10 clients · Out (USD)</h2><div data-chart-out></div></div></div>
      <div class="card table-scroll"><h2>Client analysis (USD)</h2>
      <table class="simple"><thead><tr><th>Client</th><th class="num">In during interval</th><th class="num">Out during interval</th>
        <th class="num">Cumulative in</th><th class="num">Cumulative out</th><th class="num">Credit</th><th class="num">Debt</th></tr></thead>
      <tbody>${
        clients
          .map(
            (client) => `<tr><td>${E(client.name)}</td>${money(client.cash_in)}${money(client.cash_out)}
        ${money(client.total_in)}${money(client.total_out)}${money(client.credit)}${money(client.debt)}</tr>`,
          )
          .join('') || '<tr><td colspan="7">No clients with payments through this date.</td></tr>'
      }</tbody></table></div>`;
    for (const kind of ['in', 'out']) {
      const field = 'cash_' + kind;
      const top = clients
        .filter((client) => client[field] > 0)
        .sort((a, b) => b[field] - a[field])
        .slice(0, 10);
      Charts.hbars(
        output.querySelector('[data-chart-' + kind + ']'),
        top.map((client) => ({
          label: client.name,
          value: Number(client[field]),
          display: usd(client[field]),
          tip: E(client.name) + ': ' + usd(client[field]) + ' USD',
        })),
      );
    }
  }

  interval.onsubmit = (event) => {
    event.preventDefault();
    report().catch(App.fail);
  };
  if (payment) {
    payment.elements.direction.onchange = () => loadMovements().catch(App.fail);
    payment.elements.move_id.onchange = () => {
      const move = movements.find((row) => row.id === Number(payment.elements.move_id.value));
      payment.elements.client.value = move?.seller || '';
      payment.elements.paid_usd.value = move ? move.billed : '';
      updateSummary();
    };
    payment.elements.paid_usd.oninput = updateSummary;
    payment.onsubmit = async (event) => {
      event.preventDefault();
      if (pending || !payment.elements.move_id.value) return;
      pending = true;
      updateSummary();
      try {
        const data = Object.fromEntries(new FormData(payment));
        const { grid, row } = movementRow(data.direction, Number(data.move_id));
        if (row?._st || grid.deleted.includes(Number(data.move_id))) {
          throw new Error('Save or discard changes to this material movement before posting a payment.');
        }
        const entry = await App.api('/api/materials/wallet', { method: 'POST', body: data });
        if (row) {
          row.wallet_id = entry.id;
          grid.updateCell(row, 'wallet_id');
        }
        payment.elements.move_id.value = '';
        payment.elements.paid_usd.value = '';
        payment.elements.note.value = '';
        App.toast('Payment posted', 'ok');
        await refresh();
      } catch (error) {
        App.fail(error);
      } finally {
        pending = false;
        updateSummary();
      }
    };
  }
  function refresh() {
    return Promise.all([loadMovements(), report()]);
  }
  return { refresh };
}
