const fs = require('fs');
const mysql = require('mysql2/promise');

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

async function connect() {
  // create the database if the user is allowed to
  const { database, ...server } = cfg;
  const c = await mysql.createConnection(server);
  await c.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await c.end();

  pool = mysql.createPool({ ...cfg, ssl: false, allowPublicKeyRetrieval: true, connectionLimit: 10, dateStrings: true, decimalNumbers: true, charset: 'utf8mb4' });
  return pool;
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

module.exports = { connect, q, one, tx, pool: () => pool, config: () => ({ ...cfg }) };
