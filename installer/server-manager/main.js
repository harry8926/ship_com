// Ship DevOps Server Manager: tray icon and control panel for the two Windows services that Setup installs –
// ShipDevOpsMySQL (MySQL) and ShipDevOps (web server: backend and frontend). Like the XAMPP control panel.
'use strict';
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

// the server files: <install folder>\resources\server (Setup) – or SHIP_SERVER_DIR while developing
const SERVER = process.env.SHIP_SERVER_DIR || path.join(process.resourcesPath, 'server');
const DEFAULTS = { port: 3000, dbPort: 3315, dataDir: path.join(process.env.ProgramData || 'C:\\ProgramData', 'ShipDevOps'), services: { web: 'ShipDevOps', mysql: 'ShipDevOpsMySQL' } };
function settings() {
  try { const j = JSON.parse(fs.readFileSync(path.join(SERVER, 'ports.json'), 'utf8').replace(/^\uFEFF/, '')); return { ...DEFAULTS, ...j, services: { ...DEFAULTS.services, ...(j.services || {}) } }; } catch { return DEFAULTS; }
}
const logsDir = () => settings().logs || path.join(settings().dataDir, 'logs');

let win = null, tray = null, quitting = false;
let status = { mysql: 'unknown', web: 'unknown', http: false };

// ---------------------------------------------------------------- services (sc.exe; its state words are not translated)
const run = (file, args) => new Promise((resolve) => execFile(file, args, { windowsHide: true, timeout: 30000 }, (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(stdout || '') + String(stderr || '') })));
async function query(name) {
  if (!name) return 'none';
  if (process.platform !== 'win32') return 'unknown';
  const r = await run('sc.exe', ['query', name]);
  if (/\b1060\b/.test(r.out)) return 'missing';
  const m = /\b[1-7]\s+(STOPPED|START_PENDING|STOP_PENDING|RUNNING|CONTINUE_PENDING|PAUSE_PENDING|PAUSED)\b/.exec(r.out);
  return m ? m[1].toLowerCase() : 'unknown';
}
function httpOk(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/license.html', timeout: 3000 }, (res) => { res.resume(); resolve(res.statusCode < 500); });
    req.on('error', () => resolve(false)); req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
async function refresh() {
  const s = settings();
  const [mysql, web] = await Promise.all([query(s.services.mysql), query(s.services.web)]);
  status = { mysql, web, http: web === 'running' ? await httpOk(s.port) : false, port: s.port, dbPort: s.dbPort, dataDir: s.dataDir, server: SERVER };
  updateTray();
  if (win && !win.isDestroyed()) win.webContents.send('status', status);
  return status;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(name, want, secs = 40) {
  for (let i = 0; i < secs * 2; i++) { if ((await query(name)) === want) return true; await wait(500); }
  return false;
}
// start / stop; if Windows refuses (no right), ask for administrator rights once (UAC)
async function control(name, action) {
  if (!name) return;
  let r = await run('sc.exe', [action, name]);
  if (r.code === 5 || /\b5\b.*(denied|Zugriff|refus)/i.test(r.out) || /OpenService FAILED 5/i.test(r.out)) {
    r = await run('powershell.exe', ['-NoProfile', '-Command', `Start-Process sc.exe -ArgumentList '${action}','${name}' -Verb RunAs -WindowStyle Hidden -Wait`]);
  }
  // 1056 = already running, 1062 = not started: fine
  await waitFor(name, action === 'start' ? 'running' : 'stopped');
}
async function act(what, action) {
  const s = settings().services;
  // the web server depends on MySQL: stop it first, start it last
  const list = what === 'all' ? ['web', 'mysql'] : [what];
  const stopOrder = ['web', 'mysql'].filter((k) => list.includes(k)), startOrder = ['mysql', 'web'].filter((k) => list.includes(k));
  if (action === 'stop' || action === 'restart') for (const k of stopOrder) await control(s[k], 'stop');
  if (action === 'start' || action === 'restart') for (const k of startOrder) await control(s[k], 'start');
  return refresh();
}

// ---------------------------------------------------------------- tray
const icon = (n) => nativeImage.createFromPath(path.join(__dirname, 'build', n));
function updateTray() {
  if (!tray) return;
  const { mysql, web } = status;
  const up = [mysql, web].filter((x) => x === 'running' || x === 'none').length;
  tray.setImage(icon(up === 2 ? 'tray-ok.png' : up === 0 ? 'tray-stop.png' : 'tray-warn.png'));
  const word = (x) => ({ running: 'running', stopped: 'stopped', missing: 'not installed', none: 'external', start_pending: 'starting…', stop_pending: 'stopping…' }[x] || x);
  tray.setToolTip(`Ship DevOps Server\nWeb server: ${word(web)}${web === 'running' && !status.http ? ' (not answering yet)' : ''}\nMySQL: ${word(mysql)}`);
  const s = settings();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open control panel', click: show },
    { label: 'Open Ship DevOps', enabled: web === 'running', click: () => shell.openExternal(`http://localhost:${s.port}/`) },
    { label: 'License…', enabled: web === 'running', click: () => shell.openExternal(`http://localhost:${s.port}/license.html`) },
    { type: 'separator' },
    { label: 'Start all', click: () => act('all', 'start') },
    { label: 'Stop all', click: () => act('all', 'stop') },
    { label: 'Restart web server', click: () => act('web', 'restart') },
    { type: 'separator' },
    { label: 'Start the control panel with Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked, args: ['--hidden'] }) },
    { label: 'Quit control panel (services keep running)', click: () => { quitting = true; app.quit(); } },
  ]));
}

function show() {
  if (!win || win.isDestroyed()) createWindow();
  else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}
function createWindow(hidden) {
  win = new BrowserWindow({
    width: 900, height: 640, minWidth: 760, minHeight: 520, show: !hidden, title: 'Ship DevOps Server', backgroundColor: '#f5f7fb',
    icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
}

// ---------------------------------------------------------------- calls from the panel
const fromUi = (e) => e.senderFrame && e.senderFrame.url.startsWith('file:');
const handle = (n, fn) => ipcMain.handle(n, (e, ...a) => { if (!fromUi(e)) throw new Error('not allowed'); return fn(...a); });
handle('status', refresh);
handle('act', (what, action) => {
  if (!['all', 'web', 'mysql'].includes(what) || !['start', 'stop', 'restart'].includes(action)) throw new Error('bad request');
  return act(what, action);
});
handle('open', (what) => {
  const s = settings();
  if (what === 'site') return shell.openExternal(`http://localhost:${s.port}/`);
  if (what === 'license') return shell.openExternal(`http://localhost:${s.port}/license.html`);
  if (what === 'logs') return shell.openPath(logsDir());
  if (what === 'data') return shell.openPath(s.dataDir);
  if (what === 'install') return shell.openPath(SERVER);
  throw new Error('bad request');
});
// last lines of a log file (web server output, web server errors, MySQL)
handle('log', (which) => {
  const files = { web: 'ShipDevOps.out.log', err: 'ShipDevOps.err.log', mysql: 'mysql.err', install: 'install.log' };
  if (!files[which]) throw new Error('bad request');
  const f = path.join(logsDir(), files[which]);
  try {
    const st = fs.statSync(f), size = Math.min(st.size, 64 * 1024);
    const fd = fs.openSync(f, 'r'); const buf = Buffer.alloc(size); fs.readSync(fd, buf, 0, size, st.size - size); fs.closeSync(fd);
    return { file: f, text: buf.toString('utf8').split(/\r?\n/).slice(-200).join('\n') };
  } catch (e) { return { file: f, text: e.code === 'ENOENT' ? '(no log yet)' : e.code === 'EPERM' || e.code === 'EACCES' ? '(no permission to read the log – open it as administrator)' : e.message }; }
});
handle('autostart', (on) => { if (on !== undefined) app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] }); return app.getLoginItemSettings().openAtLogin; });
handle('version', () => app.getVersion());

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('com.shipdevops.server');
    tray = new Tray(icon('tray-warn.png'));
    tray.on('click', show);
    tray.on('double-click', show);
    // first start after Setup: start with Windows by default
    const flag = path.join(app.getPath('userData'), 'first-run-done');
    if (!fs.existsSync(flag)) { app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] }); fs.mkdirSync(path.dirname(flag), { recursive: true }); fs.writeFileSync(flag, '1'); }
    createWindow(process.argv.includes('--hidden'));
    refresh();
    setInterval(refresh, 5000);
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', (e) => e.preventDefault());
}
