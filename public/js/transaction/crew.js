import { App } from '../core/app.js';
import { Util } from '../core/util.js';
import { TablePanel } from '../grid/table-panel.js';

const numberOrZero = Util.numberOrZero;
const roundTo = Util.roundTo;
const E = App.esc;

export function createCrew({ lk, id, parent, metadata, t, sel }) {
  // crew & salary
  const roleSalary = (rid) => (lk.roles.find((r) => r.id === Number(rid)) || {}).monthly_salary ?? null;
  const days = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1 : null);
  const addBtn = Object.assign(document.createElement('button'), {
    innerHTML: `${App.icon('employees')}Select marines…`,
    onclick: () => pickMarines(),
  });
  const copyBtn = Object.assign(document.createElement('button'), {
    innerHTML: `${App.icon('copy')}Use older transaction…`,
    onclick: () => copyCrew(),
  });
  const certBtn = Object.assign(document.createElement('a'), {
    className: 'btn',
    innerHTML: `${App.icon('certificates')}Certificates of crew`,
    href: `/certificates.html?transaction_id=${id}#marine`,
  });
  const crew = new TablePanel({
    host: '#tab-crew',
    resource: 'transaction_crew',
    orderKey: 'sort_order',
    module: 'sailing',
    parentKey: 'transaction_id',
    parent,
    metadata,
    sumSelection: true,
    rowCheckboxes: true,
    extra: App.can('sailing', true) ? [addBtn, copyBtn, certBtn] : [certBtn],
    exportTitle: () => `Crew salary ${t.ship_name} ${t.sailing_no}`,
    columns: [
      { key: 'employee_id', title: 'Marine', type: 'select', options: sel(lk.employees), width: 150 },
      { key: 'role_id', title: 'Role', type: 'select', options: sel(lk.roles), width: 130 },
      { key: 'begin_date', title: 'Begin', type: 'date' },
      { key: 'end_date', title: 'End', type: 'date' },
      { key: 'days', title: 'Days', type: 'int', sum: true, width: 55 },
      { key: 'monthly_salary', title: 'Monthly salary', type: 'number', width: 100 },
      { key: 'bonus', title: 'Bonus', type: 'number', sum: true, width: 90 },
      { key: 'deduction', title: 'Deduction', type: 'number', sum: true, width: 90 },
      { key: 'amount', title: 'Salary amount', type: 'number', sum: true, width: 110 },
      { key: 'sort_order', title: 'Order', type: 'int', width: 50 },
      { key: 'note', title: 'Note', width: 130 },
    ],
    newRow: () => ({ begin_date: t.begin_date, end_date: t.end_date, days: days(t.begin_date, t.end_date) }),
    onChange: (row, key) => {
      if (!row) return;
      const g = crew.grid;
      if (key === 'employee_id') {
        const e = lk.employees.find((x) => x.id === Number(row.employee_id));
        if (e && e.role_id && !row.role_id) {
          g.setValue(row, 'role_id', e.role_id);
          key = 'role_id';
        }
      }
      if (key === 'role_id') g.setValue(row, 'monthly_salary', roleSalary(row.role_id));
      if (key === 'begin_date' || key === 'end_date') g.setValue(row, 'days', days(row.begin_date, row.end_date));
      if (['employee_id', 'role_id', 'begin_date', 'end_date', 'days', 'monthly_salary', 'bonus', 'deduction'].includes(key)) {
        const amount =
          (numberOrZero(row.monthly_salary) / 30) * numberOrZero(row.days) + numberOrZero(row.bonus) - numberOrZero(row.deduction);
        g.setValue(row, 'amount', roundTo(amount, 2));
      }
    },
  });
  const crewNote = document.createElement('p');
  crewNote.className = 'muted';
  crewNote.textContent =
    'Salary amount = monthly salary / 30 × days + bonus − deduction. Days = end date − begin date + 1. Monthly salary comes from the normal salary table of the role.';
  document.getElementById('tab-crew').appendChild(crewNote);

  async function pickMarines() {
    if (crew.grid.isDirty()) {
      App.toast('Save the crew table first', 'err');
      return;
    }
    const inCrew = new Set(crew.grid.rows.map((r) => r.employee_id));
    const f = document.createElement('div');
    const list = () => {
      const s = f.querySelector('#fs').value,
        q = f.querySelector('#fq').value.toLowerCase();
      f.querySelector('#lst').innerHTML =
        lk.employees
          .filter(
            (e) => Number(e.visible) && !inCrew.has(e.id) && (!s || String(e.ship_id) === s) && (!q || e.name.toLowerCase().includes(q)),
          )
          .map(
            (e) =>
              `<label class="crew-option"><input type="checkbox" value="${e.id}"> ${E(e.name)} <span class="muted">${E(
                (lk.roles.find((r) => r.id === e.role_id) || {}).name ||
                  (lk.departments.find((d) => d.id === e.department_id) || {}).name ||
                  '',
              )}</span></label>`,
          )
          .join('') || '<p class="muted">No marines</p>';
    };
    f.innerHTML = `<div class="bar"><label>Ship <select id="fs"><option value="">all</option>${lk.ships
      .map((s) => `<option value="${s.id}"${s.id === t.ship_id ? ' selected' : ''}>${E(s.name)}</option>`)
      .join('')}</select></label>
      <input id="fq" placeholder="name"><button id="all">Select all</button></div><div id="lst" class="crew-options"></div>`;
    f.querySelector('#fs').onchange = list;
    f.querySelector('#fq').oninput = list;
    f.querySelector('#all').onclick = () => f.querySelectorAll('#lst input').forEach((c) => (c.checked = true));
    list();
    App.dialog({
      title: 'Organize crew – select marines',
      body: f,
      width: '640px',
      buttons: [
        { label: 'Cancel' },
        {
          label: 'Add to crew',
          cls: 'pri',
          onClick: async () => {
            const ids = [...f.querySelectorAll('#lst input:checked')].map((c) => Number(c.value));
            if (!ids.length) return false;
            const r = await App.api(`/api/sailing/${id}/crew/add`, { method: 'POST', body: { employee_ids: ids } });
            App.toast(`${r.added} marine(s) added`, 'ok');
            crew.load();
          },
        },
      ],
    });
  }
  async function copyCrew() {
    if (crew.grid.isDirty()) {
      App.toast('Save the crew table first', 'err');
      return;
    }
    const txs = (await App.lookups(true)).transactions.filter((x) => x.id !== id);
    const f = document.createElement('div');
    f.innerHTML = `<p>Copy the crew (marines, roles, salaries) of an older transaction. Dates are taken from this transaction; marines already in the crew are skipped.</p>
      <select id="src" class="source-transaction">${txs
        .map(
          (x) =>
            `<option value="${x.id}"${x.ship_id === t.ship_id ? '' : ''}>${E((lk.ships.find((s) => s.id === x.ship_id) || {}).name)} · ${E(
              x.sailing_no,
            )} · ${x.begin_date || x.year}</option>`,
        )
        .join('')}</select>`;
    const same = txs.find((x) => x.ship_id === t.ship_id);
    if (same) f.querySelector('#src').value = same.id;
    App.dialog({
      title: 'Use crew of an older transaction',
      body: f,
      width: '520px',
      buttons: [
        { label: 'Cancel' },
        {
          label: 'Copy crew',
          cls: 'pri',
          onClick: async () => {
            const r = await App.api(`/api/sailing/${id}/crew/copy`, { method: 'POST', body: { from_id: f.querySelector('#src').value } });
            App.toast(`${r.added} marine(s) added`, 'ok');
            crew.load();
          },
        },
      ],
    });
  }

  return crew;
}
