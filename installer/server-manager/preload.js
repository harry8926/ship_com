// The control panel talks to main only through these calls.
const { contextBridge, ipcRenderer } = require('electron');
const call = (n) => (...a) => ipcRenderer.invoke(n, ...a);
contextBridge.exposeInMainWorld('manager', {
  status: call('status'), act: call('act'), open: call('open'), log: call('log'), autostart: call('autostart'), version: call('version'),
  onStatus: (fn) => ipcRenderer.on('status', (e, s) => fn(s)),
});
