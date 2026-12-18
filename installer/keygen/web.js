#!/usr/bin/env node
// Ship DevOps licence keygen – web mode (Node 18+, no extra packages).
// Serves the keygen screen (ui/) to a browser: issue server and client keys for a Machine ID, check keys, list issued keys,
// manage the signing key. It uses the same key folder as the Windows program and cli.js.
//
//   node web.js                                   http://127.0.0.1:3399 (this computer only); prints a link with the access token
//   node web.js --port 4000 --dir D:\keygen       another port / key folder
//   node web.js --host 0.0.0.0 --tls-cert c.pem --tls-key k.pem   reachable from other computers (use HTTPS for that)
//   node web.js --token <secret>                  a fixed access token (also SHIP_KEYGEN_TOKEN); otherwise a new one each start
//   node web.js --no-open                         do not open the browser
//
// Run it only on a computer you trust: whoever has the token can issue keys. Backing up the signing key is only
// allowed from the keygen computer itself.
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { store, L } = require('./store');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const flag = (name) => { const i = args.indexOf('--' + name); if (i < 0) return false; args.splice(i, 1); return true; };
if (flag('help') || flag('h')) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }

const PORT = Number(opt('port', process.env.SHIP_KEYGEN_PORT || 3399));
const HOST = opt('host', '127.0.0.1');
const DIR = opt('dir');
const TOKEN = opt('token', process.env.SHIP_KEYGEN_TOKEN) || crypto.randomBytes(18).toString('base64url');
const CERT = opt('tls-cert'), KEY = opt('tls-key');
const NO_OPEN = flag('no-open');
const TLS = !!(CERT && KEY);
const LOCAL_ONLY = ['127.0.0.1', 'localhost', '::1'].includes(HOST);
if (TOKEN.length < 12) { console.error('The access token needs at least 12 characters.'); process.exit(1); }

const s = store(DIR || undefined);
const UI = path.join(__dirname, 'ui');
const VERSION = (() => { try { return require('./package.json').version; } catch { return ''; } })();
const COOKIE = 'sdkg';
// the cookie value is a hash of the token, so the token itself is not stored in the browser
const SESSION = crypto.createHash('sha256').update('ship-devops-keygen:' + TOKEN).digest('base64url');

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const isLoopback = (req) => /^(127\.|::1$|::ffff:127\.)/.test(req.socket.remoteAddress || '');
const cookies = (req) => Object.fromEntries(String(req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, v.join('=')]));
const authed = (req) => same(cookies(req)[COOKIE] || '', SESSION);

const HEAD = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'",
};
function send(res, code, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(code, { ...HEAD, 'Content-Type': type, ...extra });
  res.end(body);
}
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8');
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let n = 0; const parts = [];
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error('Request too large'), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

// ------------------------------------------------------------------ pages
const LOGIN = (msg) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Ship DevOps Keygen</title><link rel="stylesheet" href="assets/style.css"></head>
<body><main><form class="card" method="post" action="/login" id="login">
<h3>Ship DevOps Keygen</h3><p class="muted">Enter the access token that the keygen printed when it started.</p>
<label class="fld">Access token<input name="token" type="password" autofocus autocomplete="off" class="mono"></label>
${msg ? `<p class="bad">${msg}</p>` : ''}<button class="pri">Open</button></form></main></body></html>`;

function page(res) {
  // the window's screen, with the web bridge (instead of Electron's preload) loaded before app.js
  const html = fs.readFileSync(path.join(UI, 'index.html'), 'utf8').replace('<script src="app.js"></script>', '<script src="web-bridge.js"></script>\n<script src="app.js"></script>')
    .replace("img-src 'self' data:\">", "img-src 'self' data:; connect-src 'self'\">");
  send(res, 200, html, 'text/html; charset=utf-8');
}
const STATIC = {
  '/assets/style.css': ['assets/style.css', 'text/css; charset=utf-8'],
  '/assets/key.svg': ['assets/key.svg', 'image/svg+xml'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/web-bridge.js': ['web-bridge.js', 'text/javascript; charset=utf-8'],
};

// ------------------------------------------------------------------ API (same calls as the Electron window)
const status = () => ({ hasKey: s.hasKey(), fingerprint: s.hasKey() ? s.fingerprint() : null, dir: s.dir, machineId: L.machineId(), version: VERSION, web: true });
const API = {
  status: () => status(),
  issue: (b) => s.issue(b.fields || {}),
  verify: (b) => s.verify(String(b.key || '')),
  history: () => s.history(),
  create: (b) => { if (s.hasKey() && b.force !== true) throw new Error('A signing key already exists'); s.create(true); return status(); },
  import: (b) => { s.savePrivate(String(b.pem || '')); return status(); },
  'public-key': () => ({ name: 'public-key.js', text: s.publicKeyJs() }),
  backup: (b, req) => {
    if (!isLoopback(req)) throw Object.assign(new Error('For safety the signing key can only be backed up on the keygen computer itself'), { status: 403 });
    return { name: 'ship-devops-private-key.pem', text: s.privatePem() };
  },
};

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  // only names this server answers to (stops DNS-rebinding pages from reaching it)
  if (LOCAL_ONLY && !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(String(req.headers.host || ''))) return send(res, 421, 'Wrong host');

  if (p === '/assets/style.css') return send(res, 200, fs.readFileSync(path.join(UI, STATIC[p][0])), STATIC[p][1]);
  // link with ?t=<token>: remember it in a cookie and drop it from the address bar
  if (req.method === 'GET' && url.searchParams.has('t')) {
    if (!same(url.searchParams.get('t'), TOKEN)) return send(res, 403, LOGIN('Wrong access token.'), 'text/html; charset=utf-8');
    return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': `${COOKIE}=${SESSION}; Path=/; HttpOnly; SameSite=Strict${TLS ? '; Secure' : ''}` });
  }
  if (req.method === 'POST' && p === '/login') {
    const token = new URLSearchParams(await readBody(req, 4096)).get('token') || '';
    if (!same(token, TOKEN)) { await new Promise((r) => setTimeout(r, 800)); return send(res, 403, LOGIN('Wrong access token.'), 'text/html; charset=utf-8'); }
    return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': `${COOKIE}=${SESSION}; Path=/; HttpOnly; SameSite=Strict${TLS ? '; Secure' : ''}` });
  }
  if (!authed(req)) return p.startsWith('/api/') ? json(res, 401, { error: 'Not signed in' }) : send(res, 200, LOGIN(), 'text/html; charset=utf-8');

  if (req.method === 'GET' && (p === '/' || p === '/index.html')) return page(res);
  if (req.method === 'GET' && STATIC[p]) return send(res, 200, fs.readFileSync(path.join(p === '/web-bridge.js' ? __dirname : UI, STATIC[p][0])), STATIC[p][1]);
  if (p === '/logout') return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0` });

  const m = /^\/api\/([a-z-]+)$/.exec(p);
  if (m && req.method === 'POST') {
    // JSON with a custom header: a form on another site cannot send that
    if (req.headers['x-keygen'] !== '1' || !/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 400, { error: 'Bad request' });
    const fn = API[m[1]]; if (!fn) return json(res, 404, { error: 'Unknown call' });
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      return json(res, 200, { result: await fn(body, req) });
    } catch (e) { return json(res, e.status || 400, { error: e.message }); }
  }
  return send(res, 404, 'Not found');
}

const server = TLS ? https.createServer({ cert: fs.readFileSync(CERT), key: fs.readFileSync(KEY) }, (q, r) => handle(q, r).catch((e) => json(r, 500, { error: e.message })))
  : http.createServer((q, r) => handle(q, r).catch((e) => json(r, 500, { error: e.message })));
server.listen(PORT, HOST, () => {
  const base = `${TLS ? 'https' : 'http'}://${LOCAL_ONLY ? '127.0.0.1' : HOST === '0.0.0.0' || HOST === '::' ? '<this-computer>' : HOST}:${PORT}`;
  console.log(`Ship DevOps Keygen (web) – key folder: ${s.dir}`);
  console.log(s.hasKey() ? `Signing key: ${s.fingerprint()}` : 'No signing key yet: create or import one in the "Signing key" tab.');
  console.log(`\nOpen:          ${base}/?t=${TOKEN}\nAccess token:  ${TOKEN}\n`);
  if (!LOCAL_ONLY && !TLS) console.warn('WARNING: reachable from the network over plain HTTP. The token and the keys travel unencrypted; use --tls-cert/--tls-key.');
  console.log('Stop with Ctrl+C.');
  if (LOCAL_ONLY && !NO_OPEN) {
    const link = `${base}/?t=${TOKEN}`;
    const [cmd, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', link]] : process.platform === 'darwin' ? ['open', [link]] : ['xdg-open', [link]];
    execFile(cmd, a, { windowsHide: true }, () => {});
  }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use: choose another with --port.` : e.message); process.exit(1); });
