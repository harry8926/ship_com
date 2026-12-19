// MySQL connection pool, schema creation and first-run seed data.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { hashPassword } = require('./auth-util');

const cfg = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3315),
  user: process.env.DB_USER || 'ship',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'ship_devops',
};
// MySQL 8 logs in with caching_sha2_password. Its first login after a MySQL restart needs the server's RSA key:
//  - MySQL on this computer (the installers' setup): fetching the key is safe, nobody is on the path;
//  - MySQL on another computer: use TLS (DB_SSL=1, and DB_SSL_CA=<ca.pem> to check its certificate).
const LOCAL = /^(127\.\d+\.\d+\.\d+|localhost|::1)$/i.test(cfg.host);
if (process.env.DB_SSL === '1') {
  cfg.ssl = process.env.DB_SSL_CA ? { ca: fs.readFileSync(process.env.DB_SSL_CA, 'utf8') } : { rejectUnauthorized: process.env.DB_SSL_VERIFY !== '0' };
} else if (LOCAL) {
  cfg.allowPublicKeyRetrieval = true;
}

let pool;

async function init() {
  // create the database if the user is allowed to
  const { database, ...server } = cfg;
  const c = await mysql.createConnection(server);
  await c.query(`CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await c.end();

  pool = mysql.createPool({ ...cfg, ssl: false, allowPublicKeyRetrieval: true, connectionLimit: 10, dateStrings: true, decimalNumbers: true, charset: 'utf8mb4' });
  await prepare();
  return pool;
}

// missing tables, migrations, starting records (at start, and after a restore of an older backup)
async function prepare() {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  for (const stmt of sql.split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)) {
    await pool.query(stmt);
  }
  await migrate();
  await seed();
}

const q = (sql, params) => pool.query(sql, params).then(([rows]) => rows);
const one = async (sql, params) => (await q(sql, params))[0];

async function tx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const r = await fn(conn);
    await conn.commit();
    return r;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

async function seedTable(table, cols, rows) {
  const { n } = await one(`SELECT COUNT(*) n FROM ${table}`);
  if (n > 0) return;
  for (const r of rows) await q(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, r);
}

// changes for databases created by older versions
async function migrate() {
  const txCols = await q("SELECT COLUMN_NAME c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transactions'");
  const missing = Array.from({ length: 8 }, (_, i) => 'metadata' + (i + 1)).filter((key) => !txCols.some((col) => col.c === key));
  if (missing.length) await q('ALTER TABLE transactions ' + missing.map((key) => 'ADD COLUMN ' + key + ' TEXT').join(', '));
  const budgetOrder = await one("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transaction_budget' AND COLUMN_NAME = 'sort_order'");
  if (!budgetOrder) await q('ALTER TABLE transaction_budget ADD COLUMN sort_order INT DEFAULT 0');
  // prices with 4 decimal places (fee per ton etc.)
  for (const t of ['transaction_items', 'material_moves']) {
    const c = await one(`SELECT NUMERIC_SCALE s FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'price'`, [t]);
    if (c && c.s < 4) await q(`ALTER TABLE ${t} MODIFY price DECIMAL(18,4)`);
  }
  const movementCols = (await q(`SELECT COLUMN_NAME c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'material_moves'`)).map((row) => row.c);
  if (!movementCols.includes('currency')) await q("ALTER TABLE material_moves ADD COLUMN currency CHAR(3) NOT NULL DEFAULT 'USD'");
  if (!movementCols.includes('exchange_rate')) await q('ALTER TABLE material_moves ADD COLUMN exchange_rate DECIMAL(18,8) NOT NULL DEFAULT 1');
  const eventCols = (await q("SELECT COLUMN_NAME c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'calendar_events'")).map((row) => row.c);
  if (!eventCols.includes('visibility')) await q("ALTER TABLE calendar_events ADD COLUMN visibility ENUM('public','private') NOT NULL DEFAULT 'public'");
  if (!eventCols.includes('recurrence')) await q("ALTER TABLE calendar_events ADD COLUMN recurrence ENUM('once','daily','weekly','monthly','yearly') NOT NULL DEFAULT 'once'");
  if (!eventCols.includes('reminder_minutes')) await q('ALTER TABLE calendar_events ADD COLUMN reminder_minutes INT NULL');
  if (!eventCols.includes('created_by')) {
    await q('ALTER TABLE calendar_events ADD COLUMN created_by INT NULL, ADD CONSTRAINT fk_calendar_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL');
  }
  const { n } = await one(`SELECT COUNT(*) n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'department_id'`);
  if (!n) {
    await q('ALTER TABLE employees ADD COLUMN department_id INT NULL AFTER department, ADD CONSTRAINT fk_emp_dept FOREIGN KEY (department_id) REFERENCES departments(id)');
    // the departments typed so far become the list in Settings
    await q(`INSERT IGNORE INTO departments (name) SELECT DISTINCT TRIM(department) FROM employees WHERE department IS NOT NULL AND TRIM(department) <> ''`);
    await q('UPDATE employees e JOIN departments d ON d.name = TRIM(e.department) SET e.department_id = d.id WHERE e.department_id IS NULL');
  }

  // photo of a site user (Users page)
  const userPhoto = await one(
    `SELECT COUNT(*) n FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'photo'`,
  );
  if (!userPhoto.n) {
    await q('ALTER TABLE users ADD COLUMN photo VARCHAR(255) NULL AFTER note');
  }

  // ship technical specification as JSON text (specs) instead of one column per item.
  // The values of the old columns are copied once; the old columns stay, unused.
  const shipCols = (await q(`SELECT COLUMN_NAME c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ships'`)).map((x) => x.c);
  if (!shipCols.includes('map_color')) await q('ALTER TABLE ships ADD COLUMN map_color CHAR(7) NULL');
  if (!shipCols.includes('specs')) {
    await q('ALTER TABLE ships ADD COLUMN specs TEXT NULL AFTER port_of_registry');
    const { SEED } = require('./specs'); // required here: specs.js needs crud.js, which needs this module
    const legacy = SEED.filter(([, , , , , col]) => col && shipCols.includes(col));
    if (legacy.length) {
      for (const ship of await q('SELECT * FROM ships')) {
        const o = {};
        for (const [abbrev, , , kind, , col] of legacy) {
          const v = ship[col];
          if (v === null || v === undefined || String(v).trim() === '') continue;
          o[abbrev] = kind === 'number' ? Number(v) : String(v).trim();
        }
        if (Object.keys(o).length) await q('UPDATE ships SET specs = ? WHERE id = ?', [JSON.stringify(o), ship.id]);
      }
    }
  }
}

async function seed() {
  await seedTable('departments', ['name', 'sort_order'], [['Management', 1], ['Office', 2], ['Accounting', 3], ['Deck', 4], ['Engine', 5], ['Catering', 6]]);
  await seedTable('ships', ['name', 'sort_order'], [1, 2, 3, 4, 5, 6].map((i) => [`Ship ${i}`, i]));
  const { SEED: SPEC_SEED } = require('./specs');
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
  const run = conn ? (s, p) => conn.query(s, p) : (s, p) => pool.query(s, p);
  await run("INSERT INTO locations (name, kind, ship_id) SELECT s.name, 'ship', s.id FROM ships s LEFT JOIN locations l ON l.ship_id = s.id WHERE l.id IS NULL");
  await run("UPDATE locations l JOIN ships s ON s.id = l.ship_id SET l.name = s.name WHERE l.kind = 'ship'");
}

module.exports = { init, prepare, q, one, tx, syncShipLocations, syncGoods, GOODS_SOURCES, pool: () => pool, config: () => ({ ...cfg }) };
