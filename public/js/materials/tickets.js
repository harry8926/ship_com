import { App } from '../core/app.js';
import { bindGridPrint } from '../grid/print.js';
import { ticketGrid } from './ticket-grid.js';
import { buildTicketView, labels, newTicketDialog } from './ticket-view.js';

const url = '/api/materials/tickets';

export function mountTickets(host, canEdit, lookups) {
  buildTicketView(host, canEdit);
  const find = (selector) => host.querySelector(selector);
  const month = find('[type=month]');
  const list = find('.ticket-list');
  const inputs = [...host.querySelectorAll('.ticket-fields input')];
  const values = () => Object.fromEntries(inputs.map((input) => [input.name, input.value]));
  let current, saved, loadedMonth, busy = false;
  const metadata = { isDirty: () => !!current && saved !== JSON.stringify(values()) };
  const grid = ticketGrid(find('.ticket-grid'), canEdit, metadata);
  const active = () => !host.classList.contains('hidden');
  const discard = () => !(metadata.isDirty() || grid.isDirty()) || App.confirm('Discard unsaved ticket changes?');

  function snapshot() {
    return {
      ...values(),
      items: grid.rows.map((row) => Object.fromEntries(grid.columns.map(({ key }) => [key, row[key]]))),
    };
  }

  function display(ticket) {
    current = ticket;
    for (const input of inputs) input.value = ticket?.[input.name] ?? '';
    saved = JSON.stringify(values());
    // Grid tracks deletions of loaded rows by ID. Line IDs are local to this snapshot.
    grid.setRows((ticket?.items || []).map((item, index) => ({ ...item, id: index + 1 })));
    find('.ticket-editor').classList.toggle('hidden', !ticket);
    find('.ticket-empty').classList.toggle('hidden', !!ticket);
    host.querySelectorAll('[data-action]:not([data-action=new])').forEach((b) => b.disabled = !ticket);
    list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.id) === ticket?.id)));
  }

  async function refresh(period, selectedId) {
    const tickets = await App.api(url + '?' + App.qs({ month: period }));
    const id = selectedId ?? tickets[0]?.id;
    const ticket = id ? await App.api(url + '/' + id) : null;
    month.value = loadedMonth = period;
    list.innerHTML = tickets.map((t) =>
      `<button data-id="${t.id}"><b>#${t.ticket_no}</b><span>${App.esc(App.fd(t.ticket_date))}</span></button>`
    ).join('') || '<p class="muted">No tickets this month</p>';
    display(ticket);
  }

  async function run(action) {
    if (busy) return;
    busy = host.inert = true;
    try {
      await action();
    } catch (error) {
      App.fail(error);
    } finally {
      busy = host.inert = false;
    }
  }

  month.onchange = async () => {
    const next = month.value;
    month.value = loadedMonth || next;
    if (next && next !== loadedMonth && await discard()) run(() => refresh(next));
  };
  list.onclick = async (event) => {
    const id = Number(event.target.closest('button')?.dataset.id);
    if (id && id !== current?.id && await discard()) run(async () => display(await App.api(url + '/' + id)));
  };

  const actions = {
    async new() {
      if (!(await discard())) return;
      const period = month.value;
      const tickets = await App.api(url + '?' + App.qs({ month: period }));
      newTicketDialog(period, tickets[0]?.ticket_no || 0, async (ticket_no) => {
        const today = App.today();
        const ticket_date = today.startsWith(period) ? today : period + '-01';
        const { id } = await App.api(url, { method: 'POST', body: { ticket_no, ticket_date } });
        await run(() => refresh(period, id));
      });
    },
    async save() {
      const body = snapshot();
      await App.api(url + '/' + current.id, { method: 'PUT', body });
      await refresh(body.ticket_date.slice(0, 7), current.id);
      App.toast('Ticket saved', 'ok');
    },
    async delete() {
      if (!(await App.confirm(`Delete ticket #${current.ticket_no} and all its rows?`))) return;
      await App.api(url + '/' + current.id, { method: 'DELETE' });
      await refresh(loadedMonth);
    },
    add: () => grid.addRow(),
    remove: () => grid.deleteSelected(),
    print: () => window.print(),
    xlsx: () => App.download(url + '/xlsx', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snapshot()),
    }),
  };
  host.querySelectorAll('[data-action]').forEach((button) => {
    const key = button.dataset.action;
    button.onclick = () => {
      if (busy) return;
      if (['add', 'remove', 'print'].includes(key)) actions[key]();
      else run(actions[key]);
    };
  });
  const shortcuts = { n: 'new', p: 'print', s: 'save', i: 'add', d: 'remove', o: 'xlsx' };
  document.addEventListener('keydown', (event) => {
    if (!active() || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || document.querySelector('dialog[open]')) return;
    const key = shortcuts[event.key.toLowerCase()];
    const button = key && find(`[data-action="${key}"]`);
    if (!button) return;
    event.preventDefault();
    if (!event.repeat) {
      document.activeElement?.blur();
      button.click();
    }
  });
  bindGridPrint(() => {
    if (!active() || !current) return;
    return {
      grid, title: 'Material ticket',
      fields: inputs.map(({ name, value }) => ({ name: labels[name], value })),
    };
  });
  display(null);
  return {
    show() {
      const { business, locations } = lookups();
      const options = (rows) => rows.map((r) => `<option value="${App.esc(r.name)}"></option>`).join('');
      find('#ticket-business').innerHTML = options(business);
      find('#ticket-locations').innerHTML = options(locations);
      if (!loadedMonth) run(() => refresh(month.value));
    },
  };
}
