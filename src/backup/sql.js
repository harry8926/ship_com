const { Readable } = require('stream');
const mysql = require('mysql2/promise');
const db = require('../db');

// database → SQL
const q = (s) => '`' + String(s).replace(/`/g, '``') + '`';
async function dumpConnection() {
  const c = await mysql.createConnection({ ...db.config(), charset: 'utf8mb4', dateStrings: true, supportBigNumbers: true, bigNumberStrings: true, decimalNumbers: false });
  try {
    await c.query("SET time_zone = '+00:00'");
    await c.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await c.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    return c;
  } catch (error) {
    await c.end().catch(() => {});
    throw error;
  }
}
// the SQL text, streamed table by table; counts[] gets the rows per table
function sqlStream(counts) {
  async function* gen() {
    const c = await dumpConnection();
    try {
      const cfg = db.config();
      yield `-- Ship DevOps backup of database ${cfg.database}, ${new Date().toISOString()}\n`;
      yield "SET NAMES utf8mb4;\nSET time_zone = '+00:00';\nSET FOREIGN_KEY_CHECKS = 0;\nSET UNIQUE_CHECKS = 0;\nSET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';\n\n";
      const [tables] = await c.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
      for (const t of tables.map((r) => Object.values(r)[0])) {
        const [[cr]] = await c.query(`SHOW CREATE TABLE ${q(t)}`);
        yield `-- table ${t}\nDROP TABLE IF EXISTS ${q(t)};\n${cr['Create Table']};\n`;
        const [cols] = await c.query("SELECT COLUMN_NAME n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND EXTRA NOT LIKE '%VIRTUAL GENERATED%' AND EXTRA NOT LIKE '%STORED GENERATED%' ORDER BY ORDINAL_POSITION", [t]);
        const names = cols.map((x) => x.n);
        const head = `INSERT INTO ${q(t)} (${names.map(q).join(', ')}) VALUES `;
        let batch = [], size = 0, n = 0;
        for await (const row of c.connection.query(`SELECT ${names.map(q).join(', ')} FROM ${q(t)}`).stream({ highWaterMark: 200 })) {
          const v = '(' + names.map((k) => c.escape(row[k])).join(',') + ')';
          batch.push(v); size += v.length; n++;
          if (batch.length >= 500 || size > 1 << 20) { yield head + batch.join(',') + ';\n'; batch = []; size = 0; }
        }
        if (batch.length) yield head + batch.join(',') + ';\n';
        counts[t] = n;
        yield '\n';
      }
      yield 'SET FOREIGN_KEY_CHECKS = 1;\nSET UNIQUE_CHECKS = 1;\n';
      await c.query('COMMIT');
    } finally { await c.end().catch(() => {}); }
  }
  return Readable.from(gen());
}

module.exports = { sqlStream, q };
