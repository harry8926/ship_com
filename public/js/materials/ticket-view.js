import { App } from '../core/app.js';

export const labels = {
  ticket_no: 'Ticket no.',
  ticket_date: 'Date',
  business_type: 'Business type',
  inner_unit: 'Inner unit',
  outer_unit: 'Outer unit',
  note: 'Note',
};

export function buildTicketView(host, canEdit) {
  const button = (action, icon, text, cls = '') =>
    `<button data-action="${action}" class="${cls}">${App.icon(icon)}${text}</button>`;
  const inputs = {
    ticket_no: 'type="number" min="1" max="2147483647" required',
    ticket_date: 'type="date" required',
    business_type: 'list="ticket-business"',
    inner_unit: 'list="ticket-locations"',
    note: 'maxlength="500"',
  };
  host.innerHTML = `<div class="ticket-layout">
    <section class="card ticket-sidebar">
      <label>Month<input type="month" required value="${App.today().slice(0, 7)}"></label>
      <div class="ticket-list"></div>
    </section>
    <section class="ticket-detail">
      <div class="bar">
        ${canEdit ? button('new', 'plus', 'New <span class="k">Ctrl+N</span>') : ''}
        ${canEdit ? button('save', 'save', 'Save', 'pri') + button('delete', 'trash', 'Delete ticket', 'danger') : ''}
        <span class="sp"></span>
        ${button('print', 'printer', 'Print <span class="k">Ctrl+P</span>')}
        ${button('xlsx', 'download', 'XLSX')}
      </div>
      <div class="ticket-editor hidden">
        <div class="card ticket-fields">${Object.entries(labels).map(([key, title]) =>
          `<label>${title}<input name="${key}" ${inputs[key] || ''} ${key === 'note' ? '' : 'maxlength="200"'} ${canEdit ? '' : 'readonly'}></label>`
        ).join('')}</div>
        <datalist id="ticket-business"></datalist><datalist id="ticket-locations"></datalist>
        <div class="bar">${canEdit ? button('add', 'plus', 'Add') + button('remove', 'trash', 'Delete rows', 'danger') : ''}
          <span class="sp"></span><span class="muted">Quantity × price = cash</span></div>
        <div class="ticket-grid"></div>
      </div>
      <p class="ticket-empty muted">Choose a ticket${canEdit ? ' or click New to create one' : ''}.</p>
    </section></div>`;
}

export function newTicketDialog(month, max, create) {
  const { body } = App.dialog({
    title: 'New material ticket',
    body: `<p>${App.esc(month)} · Highest ticket number: ${max || 'None'}</p>
      <label>Ticket no. <input type="number" min="1" max="2147483647" required value="${max + 1}"></label>
      <p class="neg" role="alert"></p>`,
    buttons: [
      { label: 'Cancel' },
      { label: 'Confirm', cls: 'pri', async onClick(dialog) {
        const input = body.querySelector('input');
        if (!input.reportValidity()) return false;
        const buttons = dialog.querySelectorAll('button');
        buttons.forEach((b) => b.disabled = true);
        try {
          await create(input.valueAsNumber);
        } catch (error) {
          body.querySelector('[role=alert]').textContent = error.message;
          return false;
        } finally {
          buttons.forEach((b) => b.disabled = false);
        }
      } },
    ],
  });
  body.querySelector('input').select();
}
