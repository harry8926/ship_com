const { ref } = require('./reference');

exports.oil_consumption = {
  table: 'oil_consumption', module: 'oil', title: 'Oil consumption', order: 't.log_date, t.id', required: ['ship_id'],
  cols: {
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 }, transaction_id: { t: 'int', ref: ref('transactions', 'sailing_no'), h: 'Sailing no.', w: 12 },
    log_date: { t: 'date', h: 'Date', w: 11 }, oil_type: { t: 'str', h: 'Oil type', w: 12 },
    rob_start: { t: 'num', h: 'ROB start (t)', w: 11, fmt: '#,##0.000' }, received: { t: 'num', h: 'Received (t)', w: 11, sum: true, fmt: '#,##0.000' },
    consumed: { t: 'num', h: 'Consumed (t)', w: 11, sum: true, fmt: '#,##0.000' }, rob_end: { t: 'num', h: 'ROB end (t)', w: 11, fmt: '#,##0.000' },
    running_hours: { t: 'num', h: 'Running hours', w: 10, sum: true }, distance_nm: { t: 'num', h: 'Distance (nm)', w: 10, sum: true }, note: { t: 'str', h: 'Note', w: 18 },
  },
  filters: { ship_id: { op: 'eq', cols: ['t.ship_id'] }, transaction_id: { op: 'eq', cols: ['t.transaction_id'] }, oil_type: { op: 'like', cols: ['t.oil_type'] },
    from: { op: 'gte', cols: ['t.log_date'] }, to: { op: 'lte', cols: ['t.log_date'] } },
};
exports.ship_states = {
  table: 'ship_states', module: 'ships', title: 'Ship states', order: 't.state_time DESC, t.id DESC', required: ['ship_id', 'state_time', 'state'],
  cols: {
    ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 }, state_time: { t: 'datetime', h: 'Time', w: 17 },
    state: { t: 'enum', values: ['landing', 'sail_to_target', 'sail_to_origin', 'arrived_target', 'loading'], h: 'State', w: 15 },
    lat: { t: 'num', h: 'Latitude', w: 10 }, lon: { t: 'num', h: 'Longitude', w: 10 }, speed_kn: { t: 'num', h: 'Speed (kn)', w: 8 },
    course: { t: 'num', h: 'Course', w: 7 }, port: { t: 'str', h: 'Port / target', w: 16 }, note: { t: 'str', h: 'Note', w: 20 },
  },
  filters: {
    ship_id: { op: 'eq', cols: ['t.ship_id'] },
    // Same date boundaries as the transaction track, including reports without coordinates.
    transaction_id: {
      op: 'sql',
      sql: `EXISTS (SELECT 1 FROM transactions tx
        WHERE tx.id = ? AND tx.ship_id = t.ship_id AND t.state_time >= tx.begin_date
          AND (tx.status <> 'finished' OR tx.end_date IS NULL OR t.state_time < DATE_ADD(tx.end_date, INTERVAL 1 DAY)))`,
      n: 1,
    },
    from: { op: 'gte', cols: ['t.state_time'] },
    to: { op: 'sql', sql: 't.state_time < DATE_ADD(?, INTERVAL 1 DAY)', n: 1 },
  },
};
