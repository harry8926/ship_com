// Ship DevOps desktop client: a window on the Ship DevOps server, with a first-run screen to enter the server address.
const { app, BrowserWindow, Menu, Tray, Notification, nativeImage, dialog, shell, session, net, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const CONFIG = path.join(app.getPath('userData'), 'config.json');
const SETUP = path.join(__dirname, 'setup', 'setup.html');
const LICENSE_PAGE = path.join(__dirname, 'setup', 'license.html');
// licence code, public key and edition are copied in by ../../license/sync.js (npm start / npm run dist:* do it)
const LIC = require('./license/license');
const PUBLIC_KEY = require('./license/public-key');
const EDITION = require('./license/edition');
let win = null;
let tray = null;
let quitting = false;

function readConfig() { try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { return {}; } }
function writeConfig(c) { fs.mkdirSync(path.dirname(CONFIG), { recursive: true }); fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2)); }
let config = readConfig();

// "192.168.1.10:3000" → "http://192.168.1.10:3000"
function normalize(u) {
  let s = String(u || '').trim();
  if (!s) throw new Error('Enter the server address');
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  const url = new URL(s);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('The address must start with http:// or https://');
  return url.origin;
}
const serverOrigin = () => { try { return config.server ? new URL(config.server).origin : null; } catch { return null; } };

function get(url, credentials = 'omit', headers = {}) {
  return new Promise((resolve, reject) => {
    const request = net.request({ url, session: session.defaultSession, credentials });
    request.setHeader('Cache-Control', 'no-cache, no-store');
    for (const [name, value] of Object.entries(headers)) request.setHeader(name, value);
    request.once('error', reject);
    request.once('response', (response) => {
      const chunks = [];
      response.once('error', reject);
      response.once('aborted', () => reject(new Error('The server closed the response')));
      response.once('end', () => {
        const status = response.statusCode;
        resolve({ status, ok: status >= 200 && status < 300, body: Buffer.concat(chunks).toString('utf8') });
      });
      response.on('data', (chunk) => chunks.push(chunk));
    });
    request.end();
  });
}

async function checkServer(origin) {
  const r = await get(origin + '/login.html');
  if (!r.ok) throw new Error(`The server answered ${r.status}`);
  if (!/Ship DevOps/i.test(r.body)) throw new Error('This address does not look like a Ship DevOps server');
}

// ---------------------------------------------------------------- licence: a key for this computer, or Free mode (trial)
function licenseState() {
  const k = config.licenseKey ? LIC.verify(config.licenseKey, PUBLIC_KEY, { product: 'client' }) : { ok: false, error: 'No license key has been entered yet' };
  if (k.ok) return { ...k, mode: 'license' };
  if (EDITION.freeMode && config.trialStart) {
    const left = EDITION.trialDays - Math.floor((Date.parse(LIC.today() + 'T00:00:00Z') - Date.parse(config.trialStart + 'T00:00:00Z')) / 86400000);
    if (left > 0) return { ok: true, mode: 'trial', daysLeft: left };
    return { ok: false, mode: 'none', error: `The ${EDITION.trialDays}-day free mode ended. Enter a license key.` };
  }
  return { ...k, mode: 'none' };
}
const licensed = () => licenseState().ok;
function licenseInfo() {
  const st = licenseState(), l = st.mode === 'license' ? st.license : {};
  return {
    licensed: st.ok, mode: st.mode, error: st.ok ? null : st.error, machine_id: LIC.machineId(), customer: l.c || null, expires: l.e || null,
    days_left: st.ok ? st.daysLeft : null, free_mode: EDITION.freeMode, trial_days: EDITION.trialDays,
    trial_available: EDITION.freeMode && !config.trialStart, trial_start: config.trialStart || null,
  };
}
function showLicense() { if (win) win.loadFile(LICENSE_PAGE); }

function showSetup(error) {
  win.loadFile(SETUP, { query: { server: config.server || '', error: error || '' } });
}
function openServer() {
  if (!licensed()) return showLicense();
  const o = serverOrigin();
  if (!o) return showSetup();
  win.loadURL(o + '/');
}

function createWindow() {
  const b = config.bounds || { width: 1440, height: 900 };
  win = new BrowserWindow({
    ...b, minWidth: 900, minHeight: 600, show: false, title: 'Ship DevOps', backgroundColor: '#f5f7fb',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  if (config.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  const saveBounds = () => { config.bounds = win.getNormalBounds(); config.maximized = win.isMaximized(); writeConfig(config); };
  // closing the window keeps the client in the tray, so mail and certificate alarms still arrive; Quit ends it
  win.on('close', (e) => {
    saveBounds();
    if (quitting || !tray || config.closeToTray === false) return;
    e.preventDefault();
    win.hide();
    if (!config.trayHintShown) {
      config.trayHintShown = true; writeConfig(config);
      notify('Ship DevOps is still running', 'It stays in the tray and tells you about new mail and certificate alarms. Right-click the tray icon to quit.', null);
    }
  });

  const wc = win.webContents;
  // stay on the server; everything else opens in the normal browser
  const allowed = (u) => { try { const x = new URL(u); return x.protocol === 'file:' ? u.startsWith('file:') && /(setup|license)\.html$/.test(decodeURIComponent(x.pathname)) : x.origin === serverOrigin(); } catch { return false; } };
  wc.on('will-navigate', (e, u) => { if (!allowed(u)) { e.preventDefault(); if (/^https?:/i.test(u)) shell.openExternal(u); } });
  wc.setWindowOpenHandler(({ url }) => {
    if (allowed(url) && !url.startsWith('file:')) return { action: 'allow', overrideBrowserWindowOptions: { width: 1100, height: 800, autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } } };
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // the pages warn before leaving with unsaved table changes – ask the user like a browser does
  wc.on('will-prevent-unload', (e) => {
    const c = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Leave', 'Stay'], defaultId: 1, cancelId: 1, title: 'Unsaved changes',
      message: 'There are unsaved changes.', detail: 'Leave this page and lose them?' });
    if (c === 0) e.preventDefault();
  });
  wc.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (isMain && code !== -3 && !String(url).startsWith('file:')) showSetup(`Could not reach ${serverOrigin()} (${desc}). Check the address and that the server is running.`);
  });
  wc.on('page-title-updated', (e, t) => { e.preventDefault(); win.setTitle(t.includes('Ship DevOps') ? t : `${t} – Ship DevOps`); });
  openServer();
}

// ---------------------------------------------------------------- tray icon, mail and certificate alarms
const img = (n) => nativeImage.createFromPath(path.join(__dirname, 'build', n));
const ICON_OK = img('tray.png'), ICON_ALERT = img('tray-alert.png');
const POLL_MS = 60 * 1000;
let status = { loggedIn: false, unread: 0, expired: 0, soon: 0, user: '' };
let seenMail = null;          // ids of unread mails already announced (null = first check after start / login)
let lastCertKey = '';         // announce certificate alarms again only when they change, or once a day

function showWindow(pathname) {
  if (!win) return;
  if (pathname && serverOrigin()) win.loadURL(serverOrigin() + pathname);
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
function notify(title, body, pathname) {
  if (!Notification.isSupported()) { if (tray && process.platform === 'win32') tray.displayBalloon({ title, content: body, iconType: 'info' }); return; }
  const n = new Notification({ title, body, icon: path.join(__dirname, 'build', 'icon.png'), silent: false });
  n.on('click', () => showWindow(pathname));
  n.show();
}
function updateTray() {
  if (!tray) return;
  const alert = status.unread > 0 || status.expired > 0;
  tray.setImage(alert ? ICON_ALERT : ICON_OK);
  const lines = ['Ship DevOps'];
  if (!serverOrigin()) lines.push('No server set');
  else if (!status.loggedIn) lines.push('Not logged in');
  else {
    lines.push(status.unread ? `${status.unread} unread mail${status.unread > 1 ? 's' : ''}` : 'No new mail');
    if (status.expired || status.soon) lines.push(`Certificates: ${status.expired} expired, ${status.soon} expiring within 30 days`);
  }
  tray.setToolTip(lines.join('\n'));
  if (process.platform === 'darwin') app.setBadgeCount(status.unread);
  if (process.platform === 'win32' && win) win.setOverlayIcon(alert ? ICON_ALERT : null, alert ? 'New mail or certificate alarm' : '');
  if (process.platform === 'linux') app.setBadgeCount(status.unread);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Ship DevOps', click: () => showWindow() },
    { type: 'separator' },
    { label: status.unread ? `Mail – ${status.unread} unread` : 'Mail', enabled: status.loggedIn, click: () => showWindow('/mail.html') },
    { label: status.expired || status.soon ? `Certificate alarms – ${status.expired} expired, ${status.soon} soon` : 'Certificates', enabled: status.loggedIn, click: () => showWindow('/certificates.html') },
    { label: 'Check now', enabled: !!serverOrigin(), click: () => poll() },
    { type: 'separator' },
    { label: 'Alerts (pop-up notifications)', type: 'checkbox', checked: config.alerts !== false, click: (m) => { config.alerts = m.checked; writeConfig(config); } },
    { label: 'Keep running in the tray when the window is closed', type: 'checkbox', checked: config.closeToTray !== false, click: (m) => { config.closeToTray = m.checked; writeConfig(config); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

let polling = false;
async function poll() {
  const o = serverOrigin();
  if (!o || polling || !licensed()) { updateTray(); return; }
  polling = true;
  try {
    // the request carries the window's login cookie
    const r = await get(o + '/api/notify', 'include', { Accept: 'application/json' });
    if (r.status === 401 || r.status === 403) { status = { loggedIn: false, unread: 0, expired: 0, soon: 0, user: '' }; seenMail = null; lastCertKey = ''; return; }
    if (!r.ok) return;
    const d = JSON.parse(r.body);
    const alerts = config.alerts !== false;
    // mail: announce every unread mail not announced before (after start or login: one summary)
    const ids = new Set((d.mail.latest || []).map((m) => m.id));
    if (seenMail === null) {
      if (alerts && d.mail.unread) notify('Arrived mail', `You have ${d.mail.unread} unread mail${d.mail.unread > 1 ? 's' : ''}.`, '/mail.html');
    } else if (alerts) {
      const fresh = (d.mail.latest || []).filter((m) => !seenMail.has(m.id));
      if (fresh.length === 1) notify('Arrived mail', `From ${fresh[0].sender || 'unknown'}: ${fresh[0].subject}`, `/mail.html?id=${fresh[0].id}`);
      else if (fresh.length > 1) notify('Arrived mail', `${fresh.length} new mails – latest from ${fresh[0].sender || 'unknown'}: ${fresh[0].subject}`, '/mail.html');
    }
    seenMail = new Set([...(seenMail || []), ...ids]);
    // certificates: expired or expiring within 30 days
    const c = d.certs || { expired: 0, soon: 0, items: [] };
    const day = new Date().toISOString().slice(0, 10);
    const key = `${day}|${c.expired}|${c.soon}`;
    if (alerts && (c.expired || c.soon) && key !== lastCertKey) {
      const first = c.items[0];
      const detail = first ? `\n${first.owner} – ${first.cert || 'certificate'}: ${first.days_left < 0 ? `expired ${first.expire_date}` : `expires ${first.expire_date}`}` : '';
      notify('Expired certificate alarm', `${c.expired} expired, ${c.soon} expiring within 30 days.${detail}`, '/');
    }
    lastCertKey = key;
    status = { loggedIn: true, unread: d.mail.unread, expired: c.expired, soon: c.soon, user: d.user };
  } catch { /* server not reachable: keep the last state */ } finally { polling = false; updateTray(); }
}

function createTray() {
  tray = new Tray(ICON_OK);
  tray.on('click', () => (win && win.isVisible() && win.isFocused() ? win.hide() : showWindow()));
  tray.on('double-click', () => showWindow());
  updateTray();
  setInterval(poll, POLL_MS);
  // check soon after a page loads (e.g. right after logging in) and when the user reads mail in the window
  win.webContents.on('did-finish-load', () => setTimeout(poll, 1500));
}

function buildMenu() {
  const t = [
    { label: 'File', submenu: [
      { label: 'Home', accelerator: 'Alt+Home', click: () => openServer() },
      { label: 'Change server…', click: () => showSetup() },
      { label: 'Open in web browser', click: () => { const o = serverOrigin(); if (o) shell.openExternal(o + '/'); } },
      { type: 'separator' },
      { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: () => win && win.webContents.print() },
      { type: 'separator' },
      { label: 'Quit', accelerator: 'CmdOrCtrl+Q', click: () => { quitting = true; app.quit(); } },
    ] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [
      { label: 'Back', accelerator: 'Alt+Left', click: () => win && win.webContents.canGoBack() && win.webContents.goBack() },
      { label: 'Forward', accelerator: 'Alt+Right', click: () => win && win.webContents.canGoForward() && win.webContents.goForward() },
      // Ctrl+R refreshes the table on the page, so the window reloads with F5
      { role: 'reload', accelerator: 'F5' }, { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
      { role: 'togglefullscreen' }, { role: 'toggleDevTools' },
    ] },
    { label: 'Help', submenu: [{ label: 'License…', click: () => showLicense() }, { type: 'separator' }, { label: 'About Ship DevOps', click: () => dialog.showMessageBox(win, { type: 'info', title: 'Ship DevOps',
      message: `Ship DevOps client ${app.getVersion()}`, detail: `Server: ${serverOrigin() || 'not set'}\nElectron ${process.versions.electron}` }) }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

// the setup page asks main to test and store the address
ipcMain.handle('setup:connect', async (e, address) => {
  if (!licensed()) throw new Error('Activate the client first');
  if (!e.senderFrame || !e.senderFrame.url.startsWith('file:')) throw new Error('not allowed');
  const origin = normalize(address);
  await checkServer(origin);
  config.server = origin;
  config.recent = [origin, ...(config.recent || []).filter((x) => x !== origin)].slice(0, 5);
  writeConfig(config);
  seenMail = null; lastCertKey = '';
  openServer();
  return origin;
});
// the licence screen (a local file) asks main to check, store and continue
const fromLicensePage = (e) => !!(e.senderFrame && e.senderFrame.url.startsWith('file:') && /license\.html$/.test(decodeURIComponent(new URL(e.senderFrame.url).pathname)));
ipcMain.handle('lic:status', (e) => { if (!fromLicensePage(e)) throw new Error('not allowed'); return licenseInfo(); });
ipcMain.handle('lic:activate', (e, key) => {
  if (!fromLicensePage(e)) throw new Error('not allowed');
  const k = String(key || '').replace(/\s+/g, '');
  const v = LIC.verify(k, PUBLIC_KEY, { product: 'client' });
  if (!v.ok) throw new Error(v.error);
  config.licenseKey = k; writeConfig(config);
  return licenseInfo();
});
ipcMain.handle('lic:trial', (e) => {
  if (!fromLicensePage(e)) throw new Error('not allowed');
  if (!EDITION.freeMode) throw new Error('This edition has no free mode. Enter a license key.');
  if (!config.trialStart) { config.trialStart = LIC.today(); writeConfig(config); }
  return licenseInfo();
});
ipcMain.handle('lic:open-file', async (e) => {
  if (!fromLicensePage(e)) throw new Error('not allowed');
  const r = await dialog.showOpenDialog(win, { title: 'Open license key', properties: ['openFile'], filters: [{ name: 'License key', extensions: ['lic', 'txt'] }] });
  if (r.canceled || !r.filePaths[0]) return '';
  return fs.readFileSync(r.filePaths[0], 'utf8').slice(0, 8192);
});
ipcMain.handle('lic:proceed', (e) => { if (!fromLicensePage(e)) throw new Error('not allowed'); if (licensed()) openServer(); return licensed(); });

ipcMain.handle('setup:recent', (e) => (e.senderFrame && e.senderFrame.url.startsWith('file:') ? config.recent || [] : []));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => showWindow());
  app.on('before-quit', () => { quitting = true; });
  if (process.platform === 'win32') app.setAppUserModelId('com.shipdevops.client');
  app.whenReady().then(() => {
    // the site needs no camera, microphone, location or notifications
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['clipboard-sanitized-write', 'fullscreen'].includes(perm)));
    buildMenu();
    createWindow();
    createTray();
    // a licence or Free mode can end while the program runs
    setInterval(() => { if (!licensed() && win && !win.webContents.getURL().includes('license.html')) { showLicense(); showWindow(); } }, 3600 * 1000);
  });
  app.on('activate', () => showWindow());
  app.on('window-all-closed', () => { if (!tray) app.quit(); });
}
