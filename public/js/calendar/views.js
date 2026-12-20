import { App } from '../core/app.js';
import { iso, dateOf, timeOf, addDays, parse } from './dates.js';

const E = App.esc;

const { CALENDAR_REPEATS: REPEATS, CALENDAR_REMINDERS: REMINDERS, WEEKDAYS } = Constants;

export function renderCalendar({ m, cursor, view, period, events, showTx, withTx, lk, ship, shipName, kindName }) {
  // sailing transactions overlapping the period, as read-only entries
  function txEntries(from, to) {
    if (!showTx || !withTx) return [];
    return lk.transactions
      .filter((t) => t.begin_date && (!ship || t.ship_id === ship))
      .filter((t) => t.begin_date <= iso(to) && (t.end_date || t.begin_date) >= iso(from))
      .map((t) => ({
        tx: true,
        id: t.id,
        title: `${shipName(t.ship_id)} · ${t.sailing_no}`,
        start: t.begin_date,
        end: t.end_date || t.begin_date,
        status: t.status,
      }));
  }

  // every entry as { item, start (yyyy-mm-dd), end (yyyy-mm-dd), label }
  function entries(from, to) {
    const ev = events.map((e) => ({
      item: e,
      start: dateOf(e.start_time),
      end: dateOf(e.end_time || e.start_time),
      label: (Number(e.all_day) ? '' : timeOf(e.start_time) + ' ') + e.title,
      cls: e.kind,
    }));
    const tx = txEntries(from, to).map((t) => ({ item: t, start: t.start, end: t.end, label: t.title, cls: 'tx' }));
    return [...tx, ...ev];
  }

  const eventDetails = (event) =>
    [
      event.visibility === 'private' ? 'Private' : '',
      event.recurrence !== 'once' ? REPEATS[event.recurrence] : '',
      event.reminder_minutes == null ? '' : 'Reminder · ' + REMINDERS[event.reminder_minutes],
    ].filter(Boolean);
  const chip = (x, i) =>
    `<div class="ev ${x.cls}" data-i="${i}" title="${[x.item.title, ...(x.item.tx ? [x.item.status] : eventDetails(x.item))]
      .map(E)
      .join(' · ')}">
      ${x.item.reminder_minutes == null ? '' : App.icon('alert')} ${E(x.label)}</div>`;

  // rendering
  m.querySelector('#title').textContent = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  m.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
  const { from, to } = period();
  const shown = entries(from, to);
  if (view === 'list') renderList();
  else renderMonth();
  return shown;
  function renderMonth() {
    const todayIso = iso(new Date());
    const MAX = Constants.CALENDAR_VISIBLE_EVENTS;
    let html = WEEKDAYS.map((d) => `<div class="wd">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = addDays(from, i);
      const day = iso(d);
      const list = shown.map((x, idx) => [x, idx]).filter(([x]) => x.start <= day && x.end >= day);
      const cls = ['day', d.getMonth() !== cursor.getMonth() ? 'out' : '', day === todayIso ? 'today' : ''].join(' ');
      html += `
        <div class="${cls}" data-day="${day}">
          <span class="dn">${d.getDate()}</span>
          ${list
            .slice(0, MAX)
            .map(([x, idx]) => chip(x, idx))
            .join('')}
          ${list.length > MAX ? `<span class="more" data-more="${day}">+${list.length - MAX} more</span>` : ''}
        </div>`;
    }
    m.querySelector('#cal').innerHTML = `<div class="cal">${html}</div>`;
  }

  function renderList() {
    const days = {};
    shown.forEach((x, idx) => {
      // an entry is listed on its first day inside the month
      const day = x.start < iso(from) ? iso(from) : x.start;
      (days[day] = days[day] || []).push([x, idx]);
    });
    const keys = Object.keys(days).sort();
    if (!keys.length) {
      m.querySelector('#cal').innerHTML = '<div class="card"><p class="muted">No events in this month.</p></div>';
      return;
    }
    m.querySelector('#cal').innerHTML = `
      <div class="card agenda">
        ${keys
          .map(
            (day) => `
          <div class="dhd">${E(parse(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
          ${days[day]
            .map(([x, idx]) => {
              const it = x.item;
              const when = it.tx
                ? `${E(App.fd(x.start))} – ${E(App.fd(x.end))}`
                : Number(it.all_day)
                ? 'All day'
                : `${timeOf(it.start_time)}${it.end_time ? ' – ' + timeOf(it.end_time) : ''}`;
              const extra = it.tx
                ? E(it.status)
                : [kindName(it.kind), shipName(it.ship_id), it.location, ...eventDetails(it)].filter(Boolean).map(E).join(' · ');
              return `
                <div class="row" data-i="${idx}">
                  <span class="muted">${when}</span>
                  <div>
                    <span class="event-preview ev ${x.cls}">${E(it.title)}</span>
                    <small class="muted"> ${extra}</small>
                    ${it.note ? `<div class="event-note muted">${E(it.note)}</div>` : ''}
                  </div>
                </div>`;
            })
            .join('')}`,
          )
          .join('')}
      </div>`;
  }
}
