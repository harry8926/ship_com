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
const express = require('express');
const multer = require('multer');
const db = require('../db');
const paths = require('./config');
const { stamp, writeZip, saveOnServer } = require('./write');
const { restore } = require('./restore');
const { inspect } = require('./inspect');
const { wrap } = require('../http/shared');

const { setup } = paths;

// job state (one backup or restore at a time)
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

// HTTP
// while a restore runs: everything else waits (the database is being replaced)
function guard(req, res, next) {
  if (!busy()) return next();
  if (req.path === '/api/backup/status') return res.json({ busy: true, job: { kind: job.kind, step: job.step, started: job.started } });
  res.setHeader('Retry-After', '30');
  if (req.path.startsWith('/api/')) return res.status(503).json({ error: 'A restore is running. Try again in a minute.' });
  return res.status(503).type('html').send('<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="15"><title>Ship DevOps</title><link rel="stylesheet" href="/assets/css/restore.css"><p>A backup is being restored. This page reloads by itself.</p>');
}

const admin = (req, res, next) => (req.user && req.user.is_admin ? next() : res.status(403).json({ error: 'Only administrators can back up and restore' }));
const fileOf = (name) => {
  if (!/^[\w.-]+\.zip$/.test(String(name || '')) || name.startsWith('.')) throw Object.assign(new Error('Unknown backup'), { status: 404 });
  const f = path.join(paths.backups, name);
  if (!fs.existsSync(f)) throw Object.assign(new Error('Unknown backup'), { status: 404 });
  return f;
};

function router(uploadDir) {
  setup(uploadDir);
  const r = express.Router();
  r.use('/backup', admin);
  const upload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => { const d = path.join(paths.backups, '.incoming'); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
      filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + '.zip'),
    }),
    limits: { fileSize: 50 * 1024 ** 3, files: 1 },
  });

  r.get('/backup/status', (req, res) => res.json({ busy: busy(), running: running(), job }));
  r.get('/backup/list', wrap(async (req, res) => {
    const list = fs.readdirSync(paths.backups).filter((n) => /\.zip$/.test(n) && !n.startsWith('.')).map((n) => {
      const st = fs.statSync(path.join(paths.backups, n));
      return { name: n, size: st.size, date: st.mtime.toISOString() };
    }).sort((a, b) => b.date.localeCompare(a.date));
    res.json({ dir: paths.backups, uploads: paths.uploads, database: db.config().database, list });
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
