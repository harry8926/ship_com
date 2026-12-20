const db = require('../db');

async function latestStates() {
  return db.q(`SELECT s.id ship_id, s.name ship, s.map_color, st.state, st.state_time, st.lat, st.lon, st.speed_kn, st.course, st.port, st.note
               FROM ships s LEFT JOIN ship_states st ON st.id = (SELECT id FROM ship_states x WHERE x.ship_id = s.id ORDER BY state_time DESC, id DESC LIMIT 1)
               ORDER BY s.sort_order, s.id`);
}

// track of each ship during its current transaction (or of one given transaction): reported positions in time order
async function tracks(txId) {
  let txs;
  if (txId) txs = await db.q('SELECT t.*, s.name ship FROM transactions t JOIN ships s ON s.id = t.ship_id WHERE t.id = ?', [txId]);
  else {
    txs = [];
    for (const s of await db.q('SELECT id, name FROM ships ORDER BY sort_order, id')) {
      const t = await db.one(`SELECT t.*, ? ship FROM transactions t WHERE t.ship_id = ? AND t.status <> 'finished' AND t.begin_date IS NOT NULL AND t.begin_date <= CURDATE()
                              ORDER BY (t.status = 'sailing') DESC, t.begin_date DESC, t.id DESC LIMIT 1`, [s.name, s.id]);
      if (t) txs.push(t);
    }
  }
  const out = [];
  for (const t of txs) {
    const points = t.begin_date ? await db.q(`SELECT state_time, state, lat, lon, speed_kn, course, port FROM ship_states
        WHERE ship_id = ? AND lat IS NOT NULL AND lon IS NOT NULL AND state_time >= ?
          AND (? IS NULL OR ? <> 'finished' OR state_time < DATE_ADD(?, INTERVAL 1 DAY))
        ORDER BY state_time, id`, [t.ship_id, t.begin_date, t.end_date, t.status, t.end_date]) : [];
    out.push({ ship_id: t.ship_id, ship: t.ship, tx: { id: t.id, sailing_no: t.sailing_no, status: t.status, origin: t.origin, destination: t.destination,
      begin_date: t.begin_date, end_date: t.end_date }, points });
  }
  return out;
}

module.exports = { latestStates, tracks };
