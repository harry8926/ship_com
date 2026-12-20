// MySQL connection pool, schema creation and first-run seed data.
const fs = require('fs');
const path = require('path');
const { connect, q, one, tx, pool, config } = require('./connection');
const { syncGoods, syncShipLocations, GOODS_SOURCES } = require('./sync');
const { migrate } = require('./migrations');
const { seed } = require('./seed');

async function init() {
  const connectionPool = await connect();
  await prepare();
  return connectionPool;
}

// missing tables, migrations, starting records (at start, and after a restore of an older backup)
async function prepare() {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'db', 'schema.sql'), 'utf8');
  for (const stmt of sql.split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)) {
    await q(stmt);
  }
  await migrate();
  await seed();
}

module.exports = { init, prepare, q, one, tx, pool, config, syncShipLocations, syncGoods, GOODS_SOURCES };
