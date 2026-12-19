// Calendar: the schedule of the company and the fleet (meetings, maintenance, inspections, crew changes ...).
// Month view and list view; sailing transactions of the period are shown as well (dashed, read-only).
/* global App, Util, CalendarSchedule, Constants */
(async () => {
  const { CALENDAR_KINDS: KINDS, CALENDAR_REPEATS: REPEATS, CALENDAR_REMINDERS: REMINDERS, WEEKDAYS } = Constants;
  const me = await App.init('calendar');
  const lk = await App.lookups();
  const canEdit = App.can('calendar', true);
  const showTx = App.can('sailing');
  const E = App.esc;
  const m = document.getElementById('main');

  const kindName = (k) => (KINDS.find(([v]) => v === k) || [k, k])[1];
  const shipName = (id) => (lk.ships.find((s) => s.id === Number(id)) || {}).name || '';

  // ------------------------------------------------------------ date helpers (local time, ISO strings)
  const { localDateISO: iso } = Util;
  const parse = (s) => new Date(String(s).replace(' ', 'T'));
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const dateOf = (s) => String(s || '').slice(0, 10);
  const timeOf = (s) => String(s || '').slice(11, 16);

  // ------------------------------------------------------------ state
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
    m.querySelector('#calendar-reminders').innerHTML = alarms.length ? CalendarSchedule.card('Event reminders', alarms, { alarm: true }) : '';
  });

  // ------------------------------------------------------------ period shown and loading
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
    const result = await App.api(
      '/api/r/calendar_events?' + App.qs({ from: iso(from), to: iso(to), ship_id: ship || '' }),
    );
    if (request !== loadId) return;
    events = result;
    render();
  }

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

  const eventDetails = (event) => [
    event.visibility === 'private' ? 'Private' : '',
    event.recurrence !== 'once' ? REPEATS[event.recurrence] : '',
    event.reminder_minutes == null ? '' : 'Reminder · ' + REMINDERS[event.reminder_minutes],
  ].filter(Boolean);
  const chip = (x, i) =>
    `<div class="ev ${x.cls}" data-i="${i}" title="${[x.item.title, ...(x.item.tx ? [x.item.status] : eventDetails(x.item))].map(E).join(' · ')}">
      ${x.item.reminder_minutes == null ? '' : App.icon('alert')} ${E(x.label)}</div>`;

  // ------------------------------------------------------------ rendering
  function render() {
    m.querySelector('#title').textContent = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    m.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
    if (view === 'list') renderList();
    else renderMonth();
  }

  let shown = []; // entries currently on screen, indexed by data-i

  function renderMonth() {
    const { from, to } = period();
    shown = entries(from, to);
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
          ${list.slice(0, MAX).map(([x, idx]) => chip(x, idx)).join('')}
          ${list.length > MAX ? `<span class="more" data-more="${day}">+${list.length - MAX} more</span>` : ''}
        </div>`;
    }
    m.querySelector('#cal').innerHTML = `<div class="cal">${html}</div>`;
  }

  function renderList() {
    const { from, to } = period();
    shown = entries(from, to);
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

  // ------------------------------------------------------------ add / edit dialog
  function openEvent(ev) {
    const isNew = !ev.id;
    const ro = !canEdit || ev.can_edit === false;
    const recurring = ev.recurrence && ev.recurrence !== 'once';
    const allDay = Number(ev.all_day) === 1;
    const start = ev.series_start_time || ev.start_time;
    const end = ev.series_end_time || ev.end_time;
    const f = document.createElement('div');
    const dis = ro ? 'disabled' : '';
    f.innerHTML = `
      <div class="ev-form">
        <label>Title</label>
        <input id="f_title" class="full" value="${E(ev.title || '')}" maxlength="200" ${dis}>

        <label>Kind</label>
        <select id="f_kind" class="full" ${dis}>
          ${KINDS.map(([v, l]) => `<option value="${v}"${v === (ev.kind || 'other') ? ' selected' : ''}>${l}</option>`).join('')}
        </select>

        <label for="f_visibility">Visibility</label>
        <select id="f_visibility" class="full" ${dis}>
          <option value="public">Public</option><option value="private"${ev.visibility === 'private' ? ' selected' : ''}>Private</option>
        </select>

        <label for="f_recurrence">Repeats</label>
        <select id="f_recurrence" class="full" ${dis}>
          ${Object.entries(REPEATS).map(([v, label]) => `<option value="${v}"${v === (ev.recurrence || 'once') ? ' selected' : ''}>${label}</option>`).join('')}
        </select>

        <label for="f_reminder">Reminder</label>
        <select id="f_reminder" class="full" ${dis}>
          <option value="">None</option>
          ${Object.entries(REMINDERS).map(([v, label]) => `<option value="${v}"${v === String(ev.reminder_minutes) ? ' selected' : ''}>${label}</option>`).join('')}
        </select>

        <label>All day</label>
        <label class="full"><input type="checkbox" id="f_all" ${allDay ? 'checked' : ''} ${dis}> the whole day (or days)</label>

        <label>Start</label>
        <input type="date" id="f_sd" value="${dateOf(start)}" ${dis}>
        <input type="time" id="f_st" value="${timeOf(start) || '09:00'}" class="tm" ${dis}>

        <label>End</label>
        <input type="date" id="f_ed" value="${dateOf(end)}" ${dis}>
        <input type="time" id="f_et" value="${timeOf(end)}" class="tm" ${dis}>

        <label>Ship</label>
        <select id="f_ship" class="full" ${dis}>
          <option value="">–</option>
          ${lk.ships.map((s) => `<option value="${s.id}"${s.id === Number(ev.ship_id) ? ' selected' : ''}>${E(s.name)}</option>`).join('')}
        </select>

        <label>Location</label>
        <input id="f_loc" class="full" value="${E(ev.location || '')}" maxlength="200" ${dis}>

        <label>Note</label>
        <textarea id="f_note" class="full" maxlength="1000" ${dis}>${E(ev.note || '')}</textarea>
      </div>`;

    const $ = (id) => f.querySelector('#' + id);
    const syncTimes = () => f.querySelectorAll('.tm').forEach((t) => t.classList.toggle('invisible', $('f_all').checked));
    $('f_all').onchange = syncTimes;
    syncTimes();

    // the row to store, or an error message
    function collect() {
      const title = $('f_title').value.trim();
      const sd = $('f_sd').value;
      if (!title) return 'Please enter a title';
      if (!sd) return 'Please enter the start date';
      const all = $('f_all').checked;
      const ed = $('f_ed').value;
      const start = `${sd} ${all ? '00:00' : $('f_st').value || '00:00'}:00`;
      let end = null;
      if (ed || (!all && $('f_et').value)) {
        end = `${ed || sd} ${all ? '23:59' : $('f_et').value || '23:59'}:00`;
        if (end < start) return 'The end is before the start';
      }
      return {
        id: ev.id,
        title,
        kind: $('f_kind').value,
        visibility: $('f_visibility').value,
        recurrence: $('f_recurrence').value,
        reminder_minutes: $('f_reminder').value === '' ? null : Number($('f_reminder').value),
        all_day: all ? 1 : 0,
        start_time: start,
        end_time: end,
        ship_id: $('f_ship').value ? Number($('f_ship').value) : null,
        location: $('f_loc').value.trim() || null,
        note: $('f_note').value.trim() || null,
      };
    }

    async function store(body, msg) {
      await App.api('/api/r/calendar_events', { method: 'PUT', body });
      App.toast(msg, 'ok');
      await load();
    }

    const buttons = ro
      ? [{ label: 'Close' }]
      : [
          ...(isNew
            ? []
            : [
                {
                  label: 'Delete',
                  cls: 'danger',
                  onClick: async () => {
                    if (!(await App.confirm(recurring ? `Delete all occurrences of "${ev.title}"?` : `Delete the event "${ev.title}"?`))) return false;
                    await store({ rows: [], deleted: [ev.id] }, 'Event deleted');
                  },
                },
              ]),
          { label: 'Cancel' },
          {
            label: 'Save',
            cls: 'pri',
            onClick: async () => {
              const row = collect();
              if (typeof row === 'string') {
                App.toast(row, 'err');
                return false;
              }
              await store({ rows: [row], deleted: [] }, isNew ? 'Event added' : 'Event saved');
            },
          },
        ];

    App.dialog({ title: isNew ? 'New event' : ro ? 'Event' : recurring ? 'Edit event series' : 'Edit event', body: f, width: '560px', buttons });
    if (!ro) $('f_title').focus();
  }

  const newEvent = (day) =>
    openEvent({ start_time: `${day || App.today()} 09:00:00`, kind: 'other', ship_id: ship || null });

  // ------------------------------------------------------------ events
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
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
