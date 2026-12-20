const { ref } = require('./reference');

exports.calendar_events = {
  table: 'calendar_events',
  module: 'calendar',
  title: 'Calendar',
  order: 't.start_time, t.id',
  required: ['title', 'start_time'],
  cols: {
    title: { t: 'str', max: 200, h: 'Title', w: 24 },
    kind: { t: 'enum', values: ['meeting', 'sailing', 'maintenance', 'inspection', 'crew', 'holiday', 'other'], h: 'Kind', w: 12 },
    start_time: { t: 'datetime', h: 'Start', w: 17 },
    end_time: { t: 'datetime', h: 'End', w: 17 },
    all_day: { t: 'bool', h: 'All day', w: 8 },
    visibility: { t: 'enum', values: ['public', 'private'], h: 'Visibility' },
    recurrence: { t: 'enum', values: ['once', 'daily', 'weekly', 'monthly', 'yearly'], h: 'Repeats' },
    reminder_minutes: { t: 'int', h: 'Reminder (min)' },
    created_by: { t: 'int', export: false },
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 },
    location: { t: 'str', max: 200, h: 'Location', w: 16 },
    note: { t: 'str', max: 1000, h: 'Note', w: 30 },
  },
  filters: {
    // events that overlap the period [from, to]
    from: { op: 'sql', sql: "(t.recurrence <> 'once' OR COALESCE(t.end_time, t.start_time) >= ?)" },
    to: { op: 'sql', sql: 't.start_time < DATE_ADD(?, INTERVAL 1 DAY)' },
    ship_id: { op: 'eq', cols: ['t.ship_id'] },
    kind: { op: 'eq', cols: ['t.kind'] },
    q: { op: 'like', cols: ['t.title', 't.location', 't.note'] },
  },
};
