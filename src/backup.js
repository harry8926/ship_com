// Backup and restore of the database and the uploaded files (administrators only).
//
// A backup is one zip file:
//   backup.json    what it is: program, format, date, database name, rows per table
//   database.sql   every table: DROP TABLE, CREATE TABLE, INSERT (readable by the mysql command too)
//   uploads/...    the upload folder: photos, certificate images, mail attachments (.mail)
//
// Backups can be downloaded at once or kept on the server (BACKUP_DIR, default <upload folder>/.backups).
// A restore replaces the database and the upload folder with the backup's. This server's licence key,
// Free mode start and session secret are kept, so the licence stays valid and users stay logged in.
// While a restore runs, every other request answers 503.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { setTimeout: delay } = require('timers/promises');
const express = require('express');
const multer = require('multer');
const archiver = require('archiver'); // archiver 7: CommonJS, Node 18
const yauzl = require('yauzl');
const mysql = require('mysql2/promise');
const db = require('./db');
const license = require('./license');

const FORMAT = 1;
const APP = 'ship-devops';
const VERSION = require('../package.json').version;
const KEEP_SETTINGS = ['license_key', 'trial_start', 'session_secret']; // belong to this server, not to the data

let UPLOAD_DIR, BACKUP_DIR, TMP;
function setup(uploadDir) {
  UPLOAD_DIR = uploadDir;
  BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(UPLOAD_DIR, '.backups'));
  TMP = path.join(UPLOAD_DIR, '.restore-tmp');
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  // left over from an interrupted restore or upload
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.rmSync(path.join(BACKUP_DIR, '.incoming'), { recursive: true, force: true });
}
// names inside the upload folder that are not data (only if the backups are kept there)
function skipNames() {
  const s = new Set(['.restore-tmp']);
  const rel = path.relative(UPLOAD_DIR, BACKUP_DIR);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) s.add(rel.split(path.sep)[0]);
  return s;
}

// ---------------------------------------------------------------- job state (one backup or restore at a time)
let job = null; // { kind, step, started, finished, ok, error, file }
const busy = () => !!(job && !job.finished && job.kind === 'restore');
const running = () => !!(job && !job.finished);
function startJob(kind, fn) {
  if (running()) throw Object.assign(new Error('A backup or restore is already running'), { status: 409 });
  job = { kind, step: 'Starting', started: new Date().toISOString(), finished: null, ok: false, error: null, file: null };
  const j = job;
  Promise.resolve().then(() => fn(j)).then(() => { j.ok = true; j.step = 'Done'; })
    .catch((e) => { console.error(`${kind} failed:`, e); j.error = e.message; })
    .finally(() => { j.finished = new Date().toISOString(); });
  return job;
}

// ---------------------------------------------------------------- database → SQL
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

// ---------------------------------------------------------------- write a backup zip to a stream
async function writeZip(out, onStep = () => {}) {
  const zip = archiver('zip', { zlib: { level: 6 } });
  const counts = {};
  const sql = sqlStream(counts);
  const completed = pipeline(zip, out);
  const fail = (error) => zip.destroy(error);
  zip.on('warning', (error) => { if (error.code !== 'ENOENT') fail(error); });
  sql.on('error', fail);
  // The manifest needs the final row counts.
  sql.once('end', () => {
    if (zip.destroyed) return;
    zip.append(JSON.stringify({ app: APP, format: FORMAT, version: VERSION, created: new Date().toISOString(), database: db.config().database, tables: counts }, null, 2), { name: 'backup.json' });
    zip.finalize().catch(fail);
  });
  try {
    onStep('Database');
    zip.append(sql, { name: 'database.sql' });
    onStep('Uploaded files');
    const skip = skipNames();
    if (fs.existsSync(UPLOAD_DIR)) zip.glob('**/*', { cwd: UPLOAD_DIR, dot: true, skip: [...skip].flatMap((s) => [s, s + '/**']), ignore: [...skip].flatMap((s) => [s, s + '/**']) }, { prefix: 'uploads/' });
  } catch (error) {
    fail(error);
  }
  try {
    await completed;
  } finally {
    if (!out.writableFinished) zip.abort();
    sql.destroy();
  }
}
const stamp = () => new Date().toISOString().slice(0, 23).replace(/[-:]/g, '').replace(/[T.]/g, '-');

async function retryBusy(operation) {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt === 4 || !['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) throw error;
      await delay(100 * (attempt + 1));
    }
  }
}

async function saveOnServer(note, j) {
  const name = `ship-devops-${stamp()}${note ? '-' + note : ''}.zip`;
  const part = path.join(BACKUP_DIR, `${name}.${crypto.randomUUID()}.part`);
  const out = (await fs.promises.open(part, 'wx')).createWriteStream();
  const closed = new Promise((resolve) => out.once('close', resolve));
  try {
    await writeZip(out, (s) => { if (j) j.step = (note ? 'Backup of the current data: ' : '') + s; });
    await closed;
    await retryBusy(() => fs.promises.rename(part, path.join(BACKUP_DIR, name)));
  } catch (error) {
    out.destroy();
    await closed;
    try { await retryBusy(() => fs.promises.rm(part, { force: true })); }
    catch (cleanupError) { console.warn('Could not remove incomplete backup:', cleanupError); }
    throw error;
  }
  return name;
}

// ---------------------------------------------------------------- read a backup zip
const openZip = (file) => new Promise((res, rej) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, z) => (e ? rej(e) : res(z))));
function entries(z) {
  return new Promise((res, rej) => {
    const list = [];
    z.on('entry', (e) => { list.push(e); z.readEntry(); });
    z.on('end', () => res(list));
    z.on('error', rej);
    z.readEntry();
  });
}
const entryStream = (z, e) => new Promise((res, rej) => z.openReadStream(e, (err, s) => (err ? rej(err) : res(s))));
async function entryText(z, e, max = 1 << 20) {
  if (e.uncompressedSize > max) throw new Error(e.fileName + ' is too large');
  const s = await entryStream(z, e); const parts = [];
  for await (const c of s) parts.push(c);
  return Buffer.concat(parts).toString('utf8');
}
// a path inside uploads/ that stays inside the folder
function safeRel(name) {
  const rel = name.slice('uploads/'.length);
  if (!rel || rel.includes('\\') || rel.includes('\0') || /^[a-z]:/i.test(rel) || rel.startsWith('/')) return null;
  const parts = rel.replace(/\/$/, '').split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) return null;
  if (skipNames().has(parts[0])) return null;
  return parts.join('/');
}
// check a zip and tell what is in it
async function inspect(file) {
  const z = await openZip(file);
  try {
    const list = await entries(z);
    const man = list.find((e) => e.fileName === 'backup.json');
    const sql = list.find((e) => e.fileName === 'database.sql');
    if (!man || !sql) throw new Error('This is not a Ship DevOps backup (backup.json or database.sql is missing)');
    let m; try { m = JSON.parse(await entryText(z, man)); } catch { throw new Error('backup.json cannot be read'); }
    if (m.app !== APP) throw new Error('This is not a Ship DevOps backup');
    if (!(m.format <= FORMAT)) throw new Error('This backup was made by a newer version of Ship DevOps; update the server first');
    for (const e of list) {
      if (e.fileName === 'backup.json' || e.fileName === 'database.sql' || e.fileName === 'uploads/') continue;
      if (!e.fileName.startsWith('uploads/') || !safeRel(e.fileName)) throw new Error('The backup contains a file in a wrong place: ' + e.fileName);
    }
    const up = list.filter((e) => e.fileName.startsWith('uploads/') && !e.fileName.endsWith('/'));
    return { ...m, files: up.length, bytes: up.reduce((a, e) => a + e.uncompressedSize, 0), sql_bytes: sql.uncompressedSize };
  } finally { z.close(); }
}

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
    fs.rmSync(TMP, { recursive: true, force: true });
    fs.mkdirSync(TMP, { recursive: true });
    for (const e of list) {
      if (!e.fileName.startsWith('uploads/')) continue;
      const rel = safeRel(e.fileName); if (!rel) continue;
      const dest = path.join(TMP, ...rel.split('/'));
      if (!path.resolve(dest).startsWith(path.resolve(TMP) + path.sep)) throw new Error('Wrong path in the backup: ' + e.fileName);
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
    for (const n of fs.readdirSync(UPLOAD_DIR)) if (!skip.has(n)) fs.rmSync(path.join(UPLOAD_DIR, n), { recursive: true, force: true });
    for (const n of fs.readdirSync(TMP)) fs.renameSync(path.join(TMP, n), path.join(UPLOAD_DIR, n));
    console.log(`Restored backup made ${man.created} (${Object.keys(man.tables || {}).length} tables, ${man.files} files)`);
  } finally {
    z.close();
    fs.rmSync(TMP, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- HTTP
// while a restore runs: everything else waits (the database is being replaced)
function guard(req, res, next) {
  if (!busy()) return next();
  if (req.path === '/api/backup/status') return res.json({ busy: true, job: { kind: job.kind, step: job.step, started: job.started } });
  res.setHeader('Retry-After', '30');
  if (req.path.startsWith('/api/')) return res.status(503).json({ error: 'A restore is running. Try again in a minute.' });
  return res.status(503).type('html').send('<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="15"><title>Ship DevOps</title><link rel="stylesheet" href="/assets/css/restore.css"><p>A backup is being restored. This page reloads by itself.</p>');
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const admin = (req, res, next) => (req.user && req.user.is_admin ? next() : res.status(403).json({ error: 'Only administrators can back up and restore' }));
const fileOf = (name) => {
  if (!/^[\w.-]+\.zip$/.test(String(name || '')) || name.startsWith('.')) throw Object.assign(new Error('Unknown backup'), { status: 404 });
  const f = path.join(BACKUP_DIR, name);
  if (!fs.existsSync(f)) throw Object.assign(new Error('Unknown backup'), { status: 404 });
  return f;
};

function router(uploadDir) {
  setup(uploadDir);
  const r = express.Router();
  r.use('/backup', admin);
  const upload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => { const d = path.join(BACKUP_DIR, '.incoming'); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
      filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + '.zip'),
    }),
    limits: { fileSize: 50 * 1024 ** 3, files: 1 },
  });

  r.get('/backup/status', (req, res) => res.json({ busy: busy(), running: running(), job }));
  r.get('/backup/list', wrap(async (req, res) => {
    const list = fs.readdirSync(BACKUP_DIR).filter((n) => /\.zip$/.test(n) && !n.startsWith('.')).map((n) => {
      const st = fs.statSync(path.join(BACKUP_DIR, n));
      return { name: n, size: st.size, date: st.mtime.toISOString() };
    }).sort((a, b) => b.date.localeCompare(a.date));
    res.json({ dir: BACKUP_DIR, uploads: UPLOAD_DIR, database: db.config().database, list });
  }));
  // download a new backup at once
  r.get('/backup/download', wrap(async (req, res) => {
    if (running() && job.kind === 'restore') throw Object.assign(new Error('A restore is running'), { status: 409 });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="ship-devops-${stamp()}.zip"`);
    await writeZip(res).catch((e) => { console.error('Backup download failed:', e); res.destroy(e); });
  }));
  r.post('/backup/save', wrap(async (req, res) => {
    res.json(startJob('backup', async (j) => { j.file = await saveOnServer('', j); }));
  }));
  r.get('/backup/file/:name', wrap(async (req, res) => res.download(fileOf(req.params.name), req.params.name)));
  r.get('/backup/file/:name/info', wrap(async (req, res) => res.json(await inspect(fileOf(req.params.name)))));
  r.delete('/backup/file/:name', wrap(async (req, res) => { fs.rmSync(fileOf(req.params.name)); res.json({ ok: true }); }));

  const restoreJob = (file, safety, cleanup) => startJob('restore', async (j) => {
    try {
      await inspect(file); // before anything else: is it a backup at all?
      if (safety) j.safety = await saveOnServer('before-restore', j);
      await restore(file, j);
    } finally { if (cleanup) fs.rmSync(file, { force: true }); }
  });
  r.post('/backup/file/:name/restore', express.json(), wrap(async (req, res) => {
    res.json(restoreJob(fileOf(req.params.name), req.body && req.body.safety !== false, false));
  }));
  r.post('/backup/restore', (req, res, next) => {
    if (running()) return res.status(409).json({ error: 'A backup or restore is already running' });
    upload.single('file')(req, res, (err) => {
      if (err) return next(err);
      if (!req.file) return res.status(400).json({ error: 'Choose a backup file (.zip)' });
      inspect(req.file.path).then(() => {
        res.json(restoreJob(req.file.path, req.body.safety !== '0', true));
      }).catch((e) => { fs.rmSync(req.file.path, { force: true }); res.status(400).json({ error: e.message }); });
    });
  });
  return r;
}

module.exports = { router, guard, busy, inspect, setup };
