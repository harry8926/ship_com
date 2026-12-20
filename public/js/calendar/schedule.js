import { App } from '../core/app.js';
import { Util } from '../core/util.js';

// The dashboard and calendar share the same in-app event reminders.
export const CalendarSchedule = (() => {
  function watch(user, render) {
    const key = 'calendar.alarms.' + user.id;
    let notified = new Set(JSON.parse(sessionStorage.getItem(key) || '[]'));
    let loading = false;
    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const now = new Date();
        const clock = [now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => String(part).padStart(2, '0')).join(':');
        const result = await App.api('/api/calendar/schedule?' + App.qs({ now: Util.localDateISO(now) + ' ' + clock }));
        for (const alarm of result.alarms) {
          const id = alarm.id + '/' + alarm.start_time;
          if (!notified.has(id)) {
            notified.add(id);
            App.toast('Event reminder · ' + alarm.title);
          }
        }
        notified = new Set([...notified].slice(-200));
        sessionStorage.setItem(key, JSON.stringify([...notified]));
        render(result);
      } finally {
        loading = false;
      }
    }
    refresh().catch(App.fail);
    setInterval(() => {
      if (!document.hidden) refresh().catch(() => {});
    }, Constants.CALENDAR_REFRESH_MS);
  }

  function card(title, events, { alarm = false } = {}) {
    const E = App.esc;
    const canOpen = App.can('calendar');
    return `<div class="card calendar-schedule"><div class="card-h"><h2>${alarm ? App.icon('alert') + ' ' : ''}${E(title)}</h2></div>
      <div class="schedule-list" aria-label="${E(title)}" role="region" tabindex="0">${
      events
        .map((event) => {
          const day = event.start_time.slice(0, 10);
          const when = event.all_day ? App.fd(day) + ' · All day' : App.fdt(event.start_time);
          const detail = [when, event.ship, event.visibility === 'private' ? 'Private' : ''].filter(Boolean).map(E).join(' · ');
          const content = `<div><b>${E(event.title)}</b><small>${detail}</small></div>`;
          return canOpen
            ? `<a class="tx-item" href="/calendar.html?month=${day.slice(0, 7)}">${content}</a>`
            : `<div class="tx-item">${content}</div>`;
        })
        .join('') || '<p class="muted">No upcoming events in the next 30 days.</p>'
    }</div>
    </div>`;
  }
  return { watch, card };
})();
