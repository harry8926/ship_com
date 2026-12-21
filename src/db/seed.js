const { q, one, tx } = require('./connection');
const { syncGoods, syncShipLocations, GOODS_SOURCES } = require('./sync');
const { hashPassword } = require('../auth/credentials');
const { SEED: SPEC_SEED } = require('../services/specs');

async function seedTable(table, cols, rows) {
  const { n } = await one(`SELECT COUNT(*) n FROM ${table}`);
  if (n > 0) return;
  for (const r of rows) await q(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, r);
}

async function seed() {
  // A marker preserves an intentionally empty port list across restarts.
  await tx(async (conn) => {
    const [result] = await conn.query("INSERT IGNORE INTO app_settings (user_id, k, v) VALUES (0, 'ports_imported', '1')");
    if (result.affectedRows) {
      const ports = require('../../public/geo/ports.json');
      await conn.query('INSERT INTO ports (longitude, latitude, name) VALUES ?', [ports]);
    }
  });
  await seedTable('departments', ['name', 'sort_order'], [['Management', 1], ['Office', 2], ['Accounting', 3], ['Deck', 4], ['Engine', 5], ['Catering', 6]]);
  await seedTable('ships', ['name', 'sort_order'], [1, 2, 3, 4, 5, 6].map((i) => [`Ship ${i}`, i]));
  await seedTable('spec_items', ['abbrev', 'name', 'unit', 'kind', 'grp', 'sort_order'],
    SPEC_SEED.map(([abbrev, name, unit, kind, grp], i) => [abbrev, name, unit || null, kind, grp, (i + 1) * 10]));
  await syncShipLocations();
  if (!(await one("SELECT id FROM locations WHERE kind='store' LIMIT 1"))) await q("INSERT INTO locations (name,kind) VALUES ('Main store','store')");

  await seedTable('settlement_modes', ['code', 'name', 'sort_order'], [['CASH', 'Cash', 1], ['BANK', 'Bank transfer', 2], ['CREDIT', 'On credit', 3], ['OFFSET', 'Offset', 4]]);
  await seedTable('business_modes', ['code', 'name', 'sort_order'], [['FREIGHT', 'Freight', 1], ['SALE', 'Oil sale', 2], ['PURCHASE', 'Purchase', 3], ['SERVICE', 'Service', 4]]);
  await seedTable('subject_modes', ['code', 'name', 'sort_order'], [['DIESEL', 'Diesel', 1], ['GASOLINE', 'Gasoline', 2], ['FUEL', 'Bunker fuel', 3], ['PORT', 'Port charges', 4], ['FOOD', 'Provisions', 5], ['REPAIR', 'Repair', 6], ['OTHER', 'Other', 9]]);
  await seedTable('fee_types', ['code', 'name', 'opening_balance', 'sort_order'], [
    ['COM', 'Commission', 0, 1], ['LAND', 'Landing', 0, 2], ['PORT', 'Port dues', 0, 3],
    ['AGENT', 'Agency', 0, 4], ['PILOT', 'Pilotage', 0, 5], ['OTHER', 'Other', 0, 6]]);
  await seedTable('cert_types', ['kind', 'name', 'sort_order'], [
    ['ship', 'Certificate of Registry', 1], ['ship', 'International Tonnage Certificate', 2], ['ship', 'Load Line Certificate', 3],
    ['ship', 'Safety Construction Certificate', 4], ['ship', 'Safety Equipment Certificate', 5], ['ship', 'Safety Radio Certificate', 6],
    ['ship', 'IOPP Certificate', 7], ['ship', 'Safety Management Certificate (SMC)', 8], ['ship', 'ISSC', 9], ['ship', 'Minimum Safe Manning', 10],
    ['marine', 'Passport', 1], ['marine', "Seaman's book", 2], ['marine', 'Certificate of Competency (CoC)', 3],
    ['marine', 'Basic Safety Training', 4], ['marine', 'Tanker familiarisation (oil)', 5], ['marine', 'Medical certificate', 6]]);
  await seedTable('marine_roles', ['name', 'monthly_salary', 'sort_order'], [
    ['Master', 0, 1], ['Chief Officer', 0, 2], ['Second Officer', 0, 3], ['Third Officer', 0, 4], ['Chief Engineer', 0, 5],
    ['Second Engineer', 0, 6], ['Third Engineer', 0, 7], ['Bosun', 0, 8], ['Able Seaman', 0, 9], ['Ordinary Seaman', 0, 10],
    ['Oiler', 0, 11], ['Cook', 0, 12]]);

  // older versions stored one image per certificate in .photo: move it into cert_images once
  for (const [t, k] of [['ship_certs', 'ship_cert_id'], ['marine_certs', 'marine_cert_id']]) {
    await q(`INSERT INTO cert_images (${k}, file, sort_order) SELECT c.id, c.photo, 0 FROM ${t} c
             WHERE c.photo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cert_images i WHERE i.${k} = c.id)`);
  }

  await seedTable('goods_categories', ['name', 'sort_order'], [
    ['Fuel & lubricants', 1], ['Spare parts', 2], ['Deck stores', 3], ['Engine stores', 4],
    ['Provisions', 5], ['Safety equipment', 6], ['Chemicals', 7], ['Cargo', 8], ['Other', 9]]);
  // once: the goods typed so far become the catalogue
  if (!(await one("SELECT v FROM app_settings WHERE user_id = 0 AND k = 'goods_imported'"))) {
    for (const t of Object.keys(GOODS_SOURCES)) await syncGoods(t);
    await q("INSERT INTO app_settings (user_id, k, v) VALUES (0, 'goods_imported', '1')");
  }

  const { n } = await one('SELECT COUNT(*) n FROM users');
  if (n === 0) {
    const pw = process.env.ADMIN_PASSWORD || 'admin';
    await q('INSERT INTO users (username, full_name, pass_hash, is_admin) VALUES (?,?,?,1)', ['admin', 'Owner', hashPassword(pw)]);
    console.log(`Created user "admin" with password "${pw}" – change it on the Users page.`);
  }
}

module.exports = { seed };
