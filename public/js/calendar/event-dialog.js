import { App } from '../core/app.js';
import { dateOf, timeOf } from './dates.js';

const E = App.esc;

export function createEventEditor({ lk, canEdit, load }) {
  const { CALENDAR_KINDS: KINDS, CALENDAR_REPEATS: REPEATS, CALENDAR_REMINDERS: REMINDERS } = Constants;
  // add / edit dialog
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
          ${Object.entries(REPEATS)
            .map(([v, label]) => `<option value="${v}"${v === (ev.recurrence || 'once') ? ' selected' : ''}>${label}</option>`)
            .join('')}
        </select>

        <label for="f_reminder">Reminder</label>
        <select id="f_reminder" class="full" ${dis}>
          <option value="">None</option>
          ${Object.entries(REMINDERS)
            .map(([v, label]) => `<option value="${v}"${v === String(ev.reminder_minutes) ? ' selected' : ''}>${label}</option>`)
            .join('')}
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
                    if (!(await App.confirm(recurring ? `Delete all occurrences of "${ev.title}"?` : `Delete the event "${ev.title}"?`)))
                      return false;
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

    App.dialog({
      title: isNew ? 'New event' : ro ? 'Event' : recurring ? 'Edit event series' : 'Edit event',
      body: f,
      width: '560px',
      buttons,
    });
    if (!ro) $('f_title').focus();
  }

  return openEvent;
}
