import { App } from '../core/app.js';
import { addDays, iso } from './dates.js';
import { createEventEditor } from './event-dialog.js';
import { CalendarSchedule } from './schedule.js';
import { renderCalendar } from './views.js';

// Calendar: the schedule of the company and the fleet (meetings, maintenance, inspections, crew changes ...).
// Month view and list view; sailing transactions of the period are shown as well (dashed, read-only).
async function start() {
  const { CALENDAR_KINDS: KINDS } = Constants;
  const me = await App.init('calendar');
  const lk = await App.lookups();
  const canEdit = App.can('calendar', true);
  const showTx = App.can('sailing');
  const E = App.esc;
  const m = document.getElementById('main');

  const kindName = (k) => (KINDS.find(([v]) => v === k) || [k, k])[1];
  const shipName = (id) => (lk.ships.find((s) => s.id === Number(id)) || {}).name || '';

  // state
  const qp = new URLSearchParams(location.search);
  const now = new Date();
  let cursor = new Date(now.getFullYear(), now.getMonth(), 1); // first day of the shown month
  if (/^\d{4}-\d{2}$/.test(qp.get('month') || '')) {
    const [y, mo] = qp.get('month').split('-').map(Number);
    cursor = new Date(y, mo - 1, 1);
  }
  let view = localStorage.getItem('calendar.view') || 'month';
  let ship = Number(localStorage.getItem('calendar.ship')) || 0;
  let withTx = localStorage.getItem('calendar.tx') !== '0';
  let events = [];
  let loadId = 0;

  m.innerHTML = `
    <h1>Calendar</h1>
    <div class="bar card cal-bar">
      <button id="prev" class="iconbtn" title="Previous month">‹</button>
      <button id="today">Today</button>
      <button id="next" class="iconbtn" title="Next month">›</button>
      <h2 id="title"></h2>
      <div class="tabs" id="views">
        <button data-v="month">Month</button>
        <button data-v="list">List</button>
      </div>
      <span class="sp"></span>
      <label>Ship
        <select id="ship">
          <option value="0">All ships</option>
          ${lk.ships.map((s) => `<option value="${s.id}">${E(s.name)}</option>`).join('')}
        </select>
      </label>
      ${showTx ? '<label class="muted"><input type="checkbox" id="withTx"> Sailing transactions</label>' : ''}
      ${canEdit ? `<button id="add" class="pri" title="New event (Ctrl+I)">${App.icon('plus')}Event</button>` : ''}
    </div>
    <div id="calendar-reminders"></div>
    <div id="cal"></div>
    <div class="cal-legend">
      ${KINDS.map(([k, l]) => `<span class="ev ${k}">${l}</span>`).join('')}
      ${showTx ? '<span class="ev tx">Sailing transaction</span>' : ''}
    </div>
    <p class="muted">
      ${canEdit ? 'Click a day to add an event, click an event to edit or delete it.' : 'Click an event to see its details.'}
      Dashed entries are sailing transactions: click one to open it.
    </p>`;

  const shipEl = m.querySelector('#ship');
  shipEl.value = ship;
  const txEl = m.querySelector('#withTx');
  if (txEl) txEl.checked = withTx;
  CalendarSchedule.watch(me, ({ alarms }) => {
    m.querySelector('#calendar-reminders').innerHTML = alarms.length
      ? CalendarSchedule.card('Event reminders', alarms, { alarm: true })
      : '';
  });

  // period shown and loading
  function period() {
    if (view === 'list') {
      const from = cursor;
      return { from, to: new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0) };
    }
    // month grid: whole weeks, Monday first
    const from = addDays(cursor, -((cursor.getDay() + 6) % 7));
    return { from, to: addDays(from, 41) };
  }

  async function load() {
    const request = ++loadId;
    const { from, to } = period();
    const result = await App.api('/api/r/calendar_events?' + App.qs({ from: iso(from), to: iso(to), ship_id: ship || '' }));
    if (request !== loadId) return;
    events = result;
    render();
  }

  let shown = [];
  function render() {
    shown = renderCalendar({ m, cursor, view, period, events, showTx, withTx, lk, ship, shipName, kindName });
  }

  const openEvent = createEventEditor({ lk, canEdit, load });
  const newEvent = (day) => openEvent({ start_time: `${day || App.today()} 09:00:00`, kind: 'other', ship_id: ship || null });

  // events
  m.querySelector('#cal').addEventListener('click', (e) => {
    const evEl = e.target.closest('[data-i]');
    if (evEl) {
      const x = shown[Number(evEl.dataset.i)];
      if (x.item.tx) location.href = `/transaction.html?id=${x.item.id}`;
      else openEvent(x.item);
      return;
    }
    const more = e.target.closest('[data-more]');
    if (more) {
      // show that month as a list, where every event of the day is visible
      view = 'list';
      localStorage.setItem('calendar.view', view);
      load().catch(App.fail);
      return;
    }
    const day = e.target.closest('[data-day]');
    if (day && canEdit) newEvent(day.dataset.day);
  });

  const move = (months) => {
    cursor = months ? new Date(cursor.getFullYear(), cursor.getMonth() + months, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
    load().catch(App.fail);
  };
  m.querySelector('#prev').onclick = () => move(-1);
  m.querySelector('#next').onclick = () => move(1);
  m.querySelector('#today').onclick = () => move(0);

  m.querySelector('#views').onclick = (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    view = b.dataset.v;
    localStorage.setItem('calendar.view', view);
    load().catch(App.fail);
  };

  shipEl.onchange = () => {
    ship = Number(shipEl.value);
    localStorage.setItem('calendar.ship', ship);
    load().catch(App.fail);
  };

  if (txEl) {
    txEl.onchange = () => {
      withTx = txEl.checked;
      localStorage.setItem('calendar.tx', withTx ? '1' : '0');
      render();
    };
  }

  if (canEdit) {
    m.querySelector('#add').onclick = () => newEvent();
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'i' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        newEvent();
      }
    });
  }

  load().catch(App.fail);
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
