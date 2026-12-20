const { q } = require('./connection');

// goods typed on the Materials / Sailing pages that are not in the catalogue yet are added to it (uncategorised).
// ids: only these rows of the source table (all rows when omitted). The latest row of a good gives its price.
const GOODS_SOURCES = { material_moves: 'material', transaction_items: 'good_name' };

async function syncGoods(table, ids) {
  const col = GOODS_SOURCES[table];
  if (!col || (ids && !ids.length)) return;
  const only = ids ? 'AND id IN (?)' : '';
  const price = table === 'material_moves' ? 's.price * s.exchange_rate' : 's.price';
  await q(
    `INSERT INTO goods (name, standard, unit, price)
     SELECT TRIM(s.${col}), s.standard, s.unit, ${price}
     FROM ${table} s
     JOIN (
       SELECT MAX(id) id FROM ${table}
       WHERE ${col} IS NOT NULL AND TRIM(${col}) <> '' ${only}
       GROUP BY TRIM(${col}), standard, unit
     ) latest ON latest.id = s.id
     WHERE NOT EXISTS (
       SELECT 1 FROM goods g
       WHERE g.name = TRIM(s.${col}) AND g.standard <=> s.standard AND g.unit <=> s.unit
     )`,
    ids ? [ids] : [],
  );
}

// every ship is also a material location
async function syncShipLocations(conn) {
  const run = conn ? (s, p) => conn.query(s, p) : q;
  await run("INSERT INTO locations (name, kind, ship_id) SELECT s.name, 'ship', s.id FROM ships s LEFT JOIN locations l ON l.ship_id = s.id WHERE l.id IS NULL");
  await run("UPDATE locations l JOIN ships s ON s.id = l.ship_id SET l.name = s.name WHERE l.kind = 'ship'");
}

module.exports = { syncGoods, syncShipLocations, GOODS_SOURCES };
