'use strict';
const crud = require('../resources/crud');

const DAY = 86400000;
const MINUTE = 60000;
const RECURRING = ['once', 'daily', 'weekly', 'monthly', 'yearly'];
const REMINDERS = [0, 15, 30, 60, 1440];

function stamp(value) {
  const match = /^([1-9]\d{3})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(value ?? ''));
  if (!match) return NaN;
  const [, y, m, d, h = '00', min = '00', sec = '00'] = match;
  const ms = Date.UTC(+y, +m - 1, +d, +h, +min, +sec);
  return new Date(ms).toISOString().slice(0, 19) === y + '-' + m + '-' + d + 'T' + h + ':' + min + ':' + sec ? ms : NaN;
}
const sqlTime = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const dayText = (ms) => sqlTime(ms).slice(0, 10);
const owned = (row, user) => row.created_by === user.id || (row.created_by == null && row.visibility === 'public');

function forUser(resource, user) {
  return {
    ...resource,
    where: "(t.visibility = 'public' OR t.created_by = ?)",
    whereParams: [user.id],
    async beforeSave(conn, { rows, deleted }) {
      const ids = [...new Set([...deleted, ...rows.map((row) => row.id).filter(Boolean)].map(Number))].sort((a, b) => a - b);
      let existing = new Map();
      if (ids.length) {
        const [current] = await conn.query('SELECT * FROM calendar_events WHERE id IN (?) ORDER BY id FOR UPDATE', [ids]);
        existing = new Map(current.map((event) => [event.id, event]));
        if (ids.some((id) => !existing.has(id) || !owned(existing.get(id), user))) {
          throw new crud.HttpError(404, 'Editable event not found.');
        }
      }
      for (const row of rows) {
        const old = existing.get(Number(row.id));
        delete row.created_by;
        const visibility = row.visibility === undefined ? old?.visibility || 'public' : row.visibility;
        const recurrence = row.recurrence === undefined ? old?.recurrence || 'once' : row.recurrence;
        const reminder = row.reminder_minutes === undefined ? old?.reminder_minutes : row.reminder_minutes;
        if (!['public', 'private'].includes(visibility) || !RECURRING.includes(recurrence) ||
            (reminder != null && (reminder === '' || !REMINDERS.includes(Number(reminder))))) {
          throw new crud.HttpError(400, 'Choose a valid visibility, recurrence, and reminder.');
        }
        const start = stamp(row.start_time === undefined ? old?.start_time : row.start_time);
        const endValue = row.end_time === undefined ? old?.end_time : row.end_time;
        if (!Number.isFinite(start) || (endValue && !(stamp(endValue) >= start))) {
          throw new crud.HttpError(400, 'Enter a valid start and an end at or after the start.');
        }
        if (!old || (old.created_by == null && visibility === 'private')) row.created_by = user.id;
      }
    },
  };
}

function expand(events, from, until, user) {
  const result = [];
  for (const event of events) {
    const start = stamp(event.start_time);
    const end = event.end_time ? stamp(event.end_time) : start;
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const duration = Math.max(0, end - start);
    const earliest = from - duration;
    const recur = event.recurrence || 'once';
    const add = (time) => {
      if (time < until && time + duration >= from) result.push({
        ...event,
        start_time: sqlTime(time),
        end_time: event.end_time ? sqlTime(time + duration) : null,
        series_start_time: event.start_time,
        series_end_time: event.end_time,
        can_edit: owned(event, user),
      });
    };
    if (recur === 'once') { add(start); continue; }
    if (recur === 'daily' || recur === 'weekly') {
      const step = DAY * (recur === 'weekly' ? 7 : 1);
      const first = start + step * Math.max(0, Math.ceil((earliest - start) / step));
      for (let time = first; time < until; time += step) add(time);
      continue;
    }

    // Keep the original day when possible. A short month uses its last day.
    const original = new Date(start);
    const lower = new Date(earliest);
    const stride = recur === 'yearly' ? 12 : 1;
    const monthDelta = (lower.getUTCFullYear() - original.getUTCFullYear()) * 12 + lower.getUTCMonth() - original.getUTCMonth();
    const clock = (start % DAY + DAY) % DAY;
    for (let offset = Math.max(0, Math.floor(monthDelta / stride)) * stride; ; offset += stride) {
      const month = original.getUTCMonth() + offset;
      const last = new Date(Date.UTC(original.getUTCFullYear(), month + 1, 0)).getUTCDate();
      const time = Date.UTC(original.getUTCFullYear(), month, Math.min(original.getUTCDate(), last)) + clock;
      if (time >= until) break;
      add(time);
    }
  }
  return result.sort((a, b) => a.start_time.localeCompare(b.start_time) || a.id - b.id);
}

async function list(resource, query, user) {
  if (!query.from || !query.to) return crud.list(resource, query);
  const from = stamp(query.from), end = stamp(query.to);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(query.from) || !/^\d{4}-\d{2}-\d{2}$/.test(query.to) ||
      !Number.isFinite(from) || !Number.isFinite(end) || end < from || end - from > 366 * DAY) {
    throw new crud.HttpError(400, 'Choose a valid calendar period of up to one year.');
  }
  return expand(await crud.list(resource, query), from, end + DAY, user);
}

async function schedule(resource, value, user) {
  const now = stamp(value);
  if (!Number.isFinite(now)) throw new crud.HttpError(400, 'Enter the current local date and time.');
  const from = dayText(now - DAY);
  const to = dayText(now + 30 * DAY);
  const events = await list(resource, { from, to }, user);
  const summary = ({ id, title, start_time, end_time, all_day, visibility, recurrence, reminder_minutes, ship_id__label: ship }) =>
    ({ id, title, start_time, end_time, all_day, visibility, recurrence, reminder_minutes, ship });
  return {
    events: events.filter((event) => stamp(event.end_time || event.start_time) >= now ||
      (event.all_day && dayText(stamp(event.end_time || event.start_time)) === dayText(now))).slice(0, 30).map(summary),
    alarms: events.filter((event) => {
      if (event.reminder_minutes == null) return false;
      const start = stamp(event.start_time);
      return now >= start - event.reminder_minutes * MINUTE && now < start + (event.all_day ? DAY : 60 * MINUTE);
    }).map(summary),
  };
}

module.exports = { forUser, expand, list, schedule };
