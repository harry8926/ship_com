const fs = require('fs');
const path = require('path');
const readline = require('readline');
const mysql = require('mysql2/promise');
const db = require('../db');
const license = require('../auth/license');
const paths = require('./config');
const { inspect, openZip, entries, entryStream, safeRel } = require('./inspect');
const { q } = require('./sql');

const { skipNames } = paths;
const KEEP_SETTINGS = ['license_key', 'trial_start', 'session_secret']; // belong to this server, not to the data

// only what database.sql of a backup contains
const ALLOWED = /^(SET (NAMES utf8mb4|time_zone = '\+00:00'|FOREIGN_KEY_CHECKS = [01]|UNIQUE_CHECKS = [01]|SQL_MODE = '[A-Z_,]*')|DROP TABLE IF EXISTS `|CREATE TABLE `|INSERT INTO `)/;

async function restore(file, j) {
  j.step = 'Checking the backup';
  const man = await inspect(file);
  const z = await openZip(file);
  try {
    const list = await entries(z);
    // 1. the files into a temporary folder first: a broken zip stops here, before anything is changed
    j.step = 'Unpacking the uploaded files';
    fs.rmSync(paths.temp, { recursive: true, force: true });
    fs.mkdirSync(paths.temp, { recursive: true });
    for (const e of list) {
      if (!e.fileName.startsWith('uploads/')) continue;
      const rel = safeRel(e.fileName); if (!rel) continue;
      const dest = path.join(paths.temp, ...rel.split('/'));
      if (!path.resolve(dest).startsWith(path.resolve(paths.temp) + path.sep)) throw new Error('Wrong path in the backup: ' + e.fileName);
      if (e.fileName.endsWith('/')) { fs.mkdirSync(dest, { recursive: true }); continue; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const s = await entryStream(z, e);
      await new Promise((res, rej) => { const w = fs.createWriteStream(dest); s.on('error', rej); w.on('error', rej); w.on('finish', res); s.pipe(w); });
    }

    // 2. the database
    j.step = 'Restoring the database';
    const keep = await db.q(`SELECT k, v FROM app_settings WHERE user_id = 0 AND k IN (${KEEP_SETTINGS.map(() => '?').join(',')})`, KEEP_SETTINGS).catch(() => []);
    const c = await mysql.createConnection({ ...db.config(), charset: 'utf8mb4', multipleStatements: false });
    try {
      await c.query("SET NAMES utf8mb4"); await c.query("SET time_zone = '+00:00'"); await c.query('SET FOREIGN_KEY_CHECKS = 0');
      // a clean database: tables that the backup does not have are removed too (they are created again empty)
      const [tables] = await c.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
      for (const t of tables.map((r) => Object.values(r)[0])) await c.query(`DROP TABLE IF EXISTS ${q(t)}`);
      const rl = readline.createInterface({ input: await entryStream(z, list.find((e) => e.fileName === 'database.sql')), crlfDelay: Infinity });
      let stmt = '', n = 0;
      for await (const line of rl) {
        if (!stmt && (!line.trim() || line.startsWith('--'))) continue;
        stmt += (stmt ? '\n' : '') + line;
        if (!line.endsWith(';')) continue;
        if (!ALLOWED.test(stmt)) throw new Error('database.sql contains a statement that a Ship DevOps backup never has: ' + stmt.slice(0, 60));
        await c.query(stmt);
        stmt = '';
        if (++n % 50 === 0) j.step = `Restoring the database (${n} statements)`;
      }
      if (stmt.trim()) throw new Error('database.sql is incomplete');
      await c.query('SET FOREIGN_KEY_CHECKS = 1');
    } finally { await c.end().catch(() => {}); }
    for (const r of keep) await db.q('INSERT INTO app_settings (user_id, k, v) VALUES (0, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [r.k, r.v]);
    // an older backup: add what this version needs
    j.step = 'Updating the database';
    await db.prepare();
    await license.load();

    // 3. swap the upload folder's contents
    j.step = 'Replacing the uploaded files';
    const skip = skipNames();
    for (const n of fs.readdirSync(paths.uploads)) if (!skip.has(n)) fs.rmSync(path.join(paths.uploads, n), { recursive: true, force: true });
    for (const n of fs.readdirSync(paths.temp)) fs.renameSync(path.join(paths.temp, n), path.join(paths.uploads, n));
    console.log(`Restored backup made ${man.created} (${Object.keys(man.tables || {}).length} tables, ${man.files} files)`);
  } finally {
    z.close();
    fs.rmSync(paths.temp, { recursive: true, force: true });
  }
}

module.exports = { restore };
