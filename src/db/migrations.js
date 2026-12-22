const { one, q } = require('./connection');
const { SEED } = require('../services/specs');

// changes for databases created by older versions
async function migrate() {
  const avatar = await one("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'avatar'");
  if (!avatar) await q("ALTER TABLE users ADD COLUMN avatar ENUM('male','female') DEFAULT NULL");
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

module.exports = { migrate };
