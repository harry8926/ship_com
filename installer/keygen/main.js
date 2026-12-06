// Ship DevOps Keygen: keeps the Ed25519 signing key and issues licence keys for the server and the client.
'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, clipboard, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { store, L } = require('./store');

let win;
const s = store(app.getPath('userData'));

function createWindow() {
  win = new BrowserWindow({
    width: 1080, height: 760, minWidth: 860, minHeight: 600, title: 'Ship DevOps Keygen', backgroundColor: '#f5f7fb',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

const status = () => ({ hasKey: s.hasKey(), fingerprint: s.hasKey() ? s.fingerprint() : null, dir: s.dir, machineId: L.machineId(), version: app.getVersion() });
const fromUi = (e) => e.senderFrame && e.senderFrame.url.startsWith('file:');
const handle = (name, fn) => ipcMain.handle(name, (e, ...a) => { if (!fromUi(e)) throw new Error('not allowed'); return fn(...a); });

handle('status', status);
handle('create', async () => {
  if (s.hasKey()) {
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Create a new key', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Replace the signing key?',
      message: 'A signing key already exists.', detail: 'Servers and clients built with the old public key will not accept keys signed with a new one. The old key is kept as a .bak file.' });
    if (r.response !== 0) return status();
  }
  s.create(true);
  return status();
});
handle('import', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Import signing key (private-key.pem)', properties: ['openFile'], filters: [{ name: 'PEM key', extensions: ['pem'] }] });
  if (r.canceled || !r.filePaths[0]) return status();
  s.savePrivate(fs.readFileSync(r.filePaths[0], 'utf8'));
  return status();
});
handle('backup', async () => {
  const r = await dialog.showSaveDialog(win, { title: 'Back up the signing key', defaultPath: 'ship-devops-private-key.pem', filters: [{ name: 'PEM key', extensions: ['pem'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, s.privatePem(), { mode: 0o600 });
  return r.filePath;
});
handle('export-public', async () => {
  const r = await dialog.showSaveDialog(win, { title: 'Save public-key.js (copy it to the license folder of the source)', defaultPath: 'public-key.js', filters: [{ name: 'JavaScript', extensions: ['js'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, s.publicKeyJs());
  return r.filePath;
});
handle('issue', (fields) => s.issue(fields));
handle('verify', (key) => s.verify(key));
handle('history', () => s.history());
handle('copy', (text) => { clipboard.writeText(String(text)); return true; });
handle('save-lic', async (key, name) => {
  const r = await dialog.showSaveDialog(win, { title: 'Save license key', defaultPath: (name || 'license').replace(/[^\w.-]+/g, '_') + '.lic', filters: [{ name: 'License key', extensions: ['lic'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, key + '\r\n');
  return r.filePath;
});
handle('open-folder', () => { fs.mkdirSync(s.dir, { recursive: true }); return shell.openPath(s.dir); });

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ label: 'Open key folder', click: () => shell.openPath(s.dir) }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'toggleDevTools' }] },
  ]));
  createWindow();
});
app.on('window-all-closed', () => app.quit());
