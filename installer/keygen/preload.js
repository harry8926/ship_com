// The keygen window talks to main only through these calls.
const { contextBridge, ipcRenderer } = require('electron');
const call = (n) => (...a) => ipcRenderer.invoke(n, ...a);
contextBridge.exposeInMainWorld('keygen', {
  status: call('status'), create: call('create'), import: call('import'), backup: call('backup'), exportPublic: call('export-public'),
  issue: call('issue'), verify: call('verify'), history: call('history'), copy: call('copy'), saveLic: call('save-lic'), openFolder: call('open-folder'),
});
