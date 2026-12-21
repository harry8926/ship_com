// Ship DevOps – fleet management web application
const path = require('path');
// settings: .env next to the program, or the file SHIP_ENV_FILE names (Windows setup keeps it in the data folder)
require('dotenv').config({ path: process.env.SHIP_ENV_FILE || path.join(__dirname, '..', '.env') });
const express = require('express');
const db = require('./db');
const auth = require('./auth');
const { UPLOAD_DIR, wrap } = require('./http/shared');
const api = require('./routes');
const license = require('./auth/license');
const backup = require('./backup');

const app = express();
const PUB = path.join(__dirname, '..', 'public');
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === '1');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.use('/assets', express.static(path.join(PUB, 'assets')));
// while a backup is being restored, everything waits
app.use(backup.guard);

// public: licence page, then (with a licence or in Free mode) the login page and its assets
app.use('/api', license.router(auth.optionalUser));
['/license.html', '/js/auth/license.js', '/js/core/constants.js'].forEach((p) => app.get(p, (req, res) => res.sendFile(path.join(PUB, p))));
app.use(license.gate);
app.use('/api/auth', auth.router);
['/login.html', '/js/auth/login.js', '/js/core/theme.js'].forEach((p) => app.get(p, (req, res) => res.sendFile(path.join(PUB, p))));

// everything else needs a session
app.use(auth.authenticate);
app.use('/vendor/leaflet', express.static(path.dirname(require.resolve('leaflet/dist/leaflet.css'))));
// never serve dot-folders of the upload folder: .mail (attachments, only through /api/mail/att), .backups, .restore-tmp
app.use('/uploads', (req, res, next) => {
  let p; try { p = decodeURIComponent(req.path); } catch { return res.status(400).end(); }
  if (p.split(/[\\/]/).some((seg) => seg.startsWith('.'))) return res.status(404).json({ error: 'Not found' });
  next();
}, express.static(UPLOAD_DIR, { fallthrough: false, dotfiles: 'deny' }));
app.use('/api', api);
app.use('/api', backup.router(UPLOAD_DIR));
// Preserve the offline map's coordinate format after edits in Settings.
app.get('/geo/ports.json', wrap(async (req, res) => {
  const ports = await db.q('SELECT longitude, latitude, name FROM ports ORDER BY id');
  res.set('Cache-Control', 'no-cache').json(ports.map(({ longitude, latitude, name }) => [longitude, latitude, name]));
}));
app.use(express.static(PUB));

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Server error: ' + (err.sqlMessage || err.message) : err.message });
});

const PORT = Number(process.env.PORT || 3000);
db.init()
  .then(auth.loadSecret)
  .then(license.start)
  .then(() => {
    const srv = app.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log(`Ship DevOps running on http://localhost:${PORT}`));
    srv.requestTimeout = 6 * 3600 * 1000; // large backup uploads (Node's default is 5 minutes)
  })
  .catch((e) => { console.error('Start-up failed:', e.message); process.exit(1); });
